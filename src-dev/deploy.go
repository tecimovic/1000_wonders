package main

import (
	"errors"
	"fmt"
	"io/fs"
	"os"
	"path/filepath"
	"sort"
	"strings"
)

const (
	ftpHost      = "digitalgeyser.com"
	ftpRemoteDir = "website_ac401764"
	firebase     = "firebase-tools@16.0.0"
)

type deployOptions struct {
	noFirebase bool
	dryRun     bool
	noMod      bool
}

// The Map Marker mod is published with lg, at /lg/lgmap.jar (a stable name,
// so the link never changes and a new copy replaces the old one).
const modJarName = "lgmap.jar"

// deploy: build, then test and publish each app's database rules, and only
// then upload, so new code never meets old rules. Any failure stops it
// before the upload.
func deploy(repo string, sel Selection, opt deployOptions) error {
	user, pass := os.Getenv("DG_FTP_USERNAME"), os.Getenv("DG_FTP_PASSWORD")
	if (user == "" || pass == "") && !opt.dryRun {
		return errors.New("DG_FTP_USERNAME and DG_FTP_PASSWORD must be set: nothing deployed")
	}
	if opt.dryRun {
		fmt.Println("Dry run: showing what would be done.")
		for _, a := range sel.Apps {
			fmt.Printf("Would build %s (%s).\n", a.Name, a.Title)
		}
	} else {
		fmt.Println("First build.")
		if err := build(repo, sel); err != nil {
			return fmt.Errorf("%w: nothing deployed", err)
		}
	}
	for _, a := range sel.Apps {
		if a.Name == "lg" {
			if err := publishMod(repo, opt); err != nil {
				return err
			}
		}
	}
	for _, a := range sel.Apps {
		if a.Rules {
			if err := publishRules(repo, a, opt); err != nil {
				return err
			}
		}
	}
	return upload(repo, sel, user, pass, opt.dryRun)
}

// publishRules tests an app's database rules in the emulator (npm run
// test:<dir>-rules) and publishes them to its Firebase project: the
// projectId in <dir>/src/firebaseConfig.js (skipped while that's empty),
// where <dir> is RulesDir() (the app's folder; site/ for home).
func publishRules(repo string, a App, opt deployOptions) error {
	env := "SKIP_" + strings.ToUpper(a.Name) + "_RULES"
	if opt.noFirebase {
		fmt.Printf("--no-firebase-deploy: not testing or publishing the database rules of %s.\n", a.Title)
		return nil
	}
	if os.Getenv(env) != "" {
		fmt.Printf("%s is set: not testing or publishing the database rules of %s (publish them by hand).\n", env, a.Title)
		return nil
	}
	cfg := "./" + a.RulesDir() + "/src/firebaseConfig.js"
	project, err := firebaseProject(repo, a.RulesDir())
	if err != nil {
		return fmt.Errorf("%w (nothing uploaded)", err)
	}
	if project == "" {
		fmt.Printf("%s has no Firebase project yet (%s): skipping its rules.\n", a.Title, cfg)
		return nil
	}
	test := []string{"run", "test:" + a.RulesDir() + "-rules"}
	publish := []string{"-y", firebase, "deploy", "--only", "database", "--config", a.RulesDir() + "/firebase.json",
		"--project", project, "--non-interactive"}
	// An app may also keep data in its database (lg: places.json into an empty database, and the types), written
	// by <dir>/scripts/deploy-data.mjs after the rules.
	data := a.RulesDir() + "/scripts/deploy-data.mjs"
	hasData := exists(filepath.Join(repo, data))
	if opt.dryRun {
		fmt.Printf("Would test the database rules of %s: npm %s\n", a.Title, strings.Join(test, " "))
		fmt.Printf("Would publish them to Firebase (%s): npx %s\n", project, strings.Join(publish, " "))
		if hasData {
			fmt.Printf("Would write its data: node %s --project %s\n", data, project)
		}
		return nil
	}
	fmt.Printf("Testing the database rules of %s.\n", a.Title)
	if err := run(repo, nil, "npm", test...); err != nil {
		return fmt.Errorf("the rules tests of %s failed: nothing uploaded", a.Name)
	}
	fmt.Printf("Publishing the database rules of %s to Firebase (%s).\n", a.Title, project)
	if err := run(repo, nil, "npx", publish...); err != nil {
		return fmt.Errorf("publishing the rules of %s failed (logged in? see AGENTS.md): nothing uploaded", a.Name)
	}
	if hasData {
		fmt.Printf("Writing the data of %s to Firebase (%s).\n", a.Title, project)
		if err := run(repo, nil, "node", data, "--project", project); err != nil {
			return fmt.Errorf("writing the data of %s failed: nothing uploaded", a.Name)
		}
	}
	return nil
}

// firebaseProject: the projectId in <dir>/src/firebaseConfig.js ("" while empty).
func firebaseProject(repo, dir string) (string, error) {
	cfg := "./" + dir + "/src/firebaseConfig.js"
	project, err := output(repo, "node", "-e",
		"import('"+cfg+"').then(m => console.log(m.default.projectId || ''))")
	if err != nil {
		return "", fmt.Errorf("reading the projectId from %s failed: %w", cfg, err)
	}
	return project, nil
}

// upload sends the selected parts of dist/ to the server with the ftp
// client. ftp's mput isn't recursive, so the script visits every folder
// (parents first) and uploads its files. The whole site: dist/'s top and
// every folder. An app: dist/<app>/ and its folders. Home: dist/'s top and
// the folders that are no app's.
func upload(repo string, sel Selection, user, pass string, dryRun bool) error {
	dist := filepath.Join(repo, "dist")
	if !exists(dist) {
		return errors.New("dist/ doesn't exist: nothing to upload")
	}
	top := false
	var dirs []string
	for _, a := range sel.Apps {
		if a.IsHome() {
			top = true
		}
		if a.IsHome() && !sel.All {
			entries, err := os.ReadDir(dist)
			if err != nil {
				return err
			}
			for _, e := range entries {
				if e.IsDir() && !sel.isAppDir(e.Name()) {
					sub, err := subdirs(dist, e.Name())
					if err != nil {
						return err
					}
					dirs = append(dirs, sub...)
				}
			}
			continue
		}
		start := a.DistDir() // "" for home with the whole site: every folder
		if !exists(filepath.Join(dist, start)) {
			if dryRun {
				fmt.Printf("dist/%s/ isn't built yet (dry run): it would be uploaded after the build.\n", start)
				continue
			}
			return fmt.Errorf("dist/%s/ doesn't exist: nothing uploaded", start)
		}
		sub, err := subdirs(dist, start)
		if err != nil {
			return err
		}
		dirs = append(dirs, sub...)
	}
	dirs = uniqueSorted(dirs)

	fmt.Println("Inventory...")
	if top {
		listFiles(dist, ".")
	}
	for _, d := range dirs {
		listFiles(dist, d)
	}

	var script strings.Builder
	script.WriteString("quote USER " + user + "\n")
	pw := pass
	if dryRun {
		pw = "********"
	}
	script.WriteString("quote PASS " + pw + "\n")
	script.WriteString("prompt\nbin\ncd " + ftpRemoteDir + "\n")
	if top {
		script.WriteString("mput *\n")
	}
	for _, d := range dirs {
		up := strings.Repeat("../", strings.Count(d, "/")+1)
		up = strings.TrimSuffix(up, "/")
		fmt.Fprintf(&script, "mkdir %s\ncd %s\nlcd %s\nmput *\ncd %s\nlcd %s\n", d, d, d, up, up)
	}
	script.WriteString("quit\n")

	if dryRun {
		fmt.Printf("Would run, in dist/: ftp -n -v %s, with this script:\n%s", ftpHost, script.String())
		return nil
	}
	fmt.Println("Initiate ftp session.")
	return run(dist, strings.NewReader(script.String()), "ftp", "-n", "-v", ftpHost)
}

// subdirs: the folders under dist/start (start itself included unless it's
// ""), as slash paths relative to dist/.
func subdirs(dist, start string) ([]string, error) {
	var out []string
	err := filepath.WalkDir(filepath.Join(dist, start), func(p string, d fs.DirEntry, err error) error {
		if err != nil {
			return err
		}
		if !d.IsDir() {
			return nil
		}
		rel, _ := filepath.Rel(dist, p)
		if rel != "." {
			out = append(out, filepath.ToSlash(rel))
		}
		return nil
	})
	return out, err
}

func listFiles(dist, dir string) {
	entries, err := os.ReadDir(filepath.Join(dist, dir))
	if err != nil {
		return
	}
	for _, e := range entries {
		if !e.IsDir() {
			fmt.Println("./" + strings.TrimPrefix(dir+"/"+e.Name(), "./"))
		}
	}
}

func uniqueSorted(in []string) []string {
	seen := map[string]bool{}
	var out []string
	for _, s := range in {
		if !seen[s] {
			seen[s] = true
			out = append(out, s)
		}
	}
	sort.Strings(out)
	return out
}

// publishMod builds the Map Marker mod and puts it into dist/lg/, so the
// upload publishes it at /lg/lgmap.jar. With --no-mod the server keeps the
// copy it has (the upload never deletes files).
func publishMod(repo string, opt deployOptions) error {
	if opt.noMod {
		fmt.Println("--no-mod: not rebuilding the Map Marker mod (the server keeps its /lg/" + modJarName + ").")
		return nil
	}
	if opt.dryRun {
		fmt.Println("Would build the Map Marker mod (./p lg mod build) and publish it as /lg/" + modJarName + ".")
		return nil
	}
	jar, err := buildMod(repo)
	if err != nil {
		return fmt.Errorf("%w (nothing uploaded; --no-mod skips the mod)", err)
	}
	data, err := os.ReadFile(jar)
	if err != nil {
		return err
	}
	dst := filepath.Join(repo, "dist", "lg", modJarName)
	if err := os.WriteFile(dst, data, 0o644); err != nil {
		return err
	}
	fmt.Printf("The Map Marker mod goes up as /lg/%s (%d KB).\n", modJarName, len(data)/1024)
	return nil
}
