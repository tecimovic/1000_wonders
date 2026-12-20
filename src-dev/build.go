package main

import (
	"encoding/json"
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"strings"
)

// build builds the selected apps into dist/. The whole site starts from an
// empty dist/. Home alone first removes what it owns: everything at dist/'s
// top that isn't another app's folder (the root vite.config.js doesn't
// empty dist/, or it would delete every app). Other apps empty their own
// dist/<app>/ (their vite.config.js says so).
func build(repo string, sel Selection) error {
	vite := filepath.Join(repo, "node_modules", ".bin", "vite")
	if !exists(vite) {
		return errors.New("node_modules/.bin/vite is missing: run npm install first")
	}
	dist := filepath.Join(repo, "dist")
	if sel.All {
		fmt.Println("Building everything.")
		if err := os.RemoveAll(dist); err != nil {
			return err
		}
	}
	for _, a := range sel.Apps {
		fmt.Printf("Building %s (%s).\n", a.Name, a.Title)
		args := []string{"build"}
		if a.IsHome() {
			if !sel.All {
				if err := cleanHome(sel, dist); err != nil {
					return err
				}
			}
		} else {
			args = append(args, "--config", a.ViteConfig())
		}
		if err := run(repo, nil, vite, args...); err != nil {
			return fmt.Errorf("building %s failed: %w", a.Name, err)
		}
	}
	if sel.All {
		return checkBuilt(repo)
	}
	return nil
}

func cleanHome(sel Selection, dist string) error {
	entries, err := os.ReadDir(dist)
	if err != nil {
		if os.IsNotExist(err) {
			return nil
		}
		return err
	}
	for _, e := range entries {
		if !sel.isAppDir(e.Name()) {
			if err := os.RemoveAll(filepath.Join(dist, e.Name())); err != nil {
				return err
			}
		}
	}
	return nil
}

// checkBuilt: the landing page and every app in public/apps.json must have
// an index.html in dist/ (CI relies on this: an app listed there but not
// built fails the build).
func checkBuilt(repo string) error {
	data, err := os.ReadFile(filepath.Join(repo, "public", "apps.json"))
	if err != nil {
		return err
	}
	var list []struct{ Title, URI string }
	if err := json.Unmarshal(data, &list); err != nil {
		return fmt.Errorf("public/apps.json: %w", err)
	}
	fmt.Println("Checking that every app was built.")
	ok := exists(filepath.Join(repo, "dist", "index.html"))
	if !ok {
		fmt.Println("MISSING dist/index.html  (landing page)")
	}
	for _, e := range list {
		page := "dist" + e.URI + "index.html"
		found := exists(filepath.Join(repo, filepath.FromSlash(strings.TrimPrefix(page, "/"))))
		mark := "ok     "
		if !found {
			mark = "MISSING"
		}
		fmt.Printf("%s %s  (%s)\n", mark, page, e.Title)
		ok = ok && found
	}
	if !ok {
		return errors.New("some apps in public/apps.json weren't built")
	}
	return nil
}
