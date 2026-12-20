package main

import (
	"encoding/json"
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"sort"
	"strings"
)

// An app of the site. "home" is the landing page: the root vite.config.js,
// built into the top of dist/. Every other app is a top-level folder with
// its own vite.config.js, built into dist/<name>/. Nothing to register:
// a new folder with a vite.config.js is a new app.
type App struct {
	Name  string // "home", or the folder name (= the uri /<name>/)
	Title string // from public/apps.json
	Rules bool   // has Firebase database rules (<RulesDir>/firebase.json)
}

// The folder of its Firebase database rules, config and tests: the app's
// own, except for home's, which live in site/ (the landing page's code).
func (a App) RulesDir() string {
	if a.IsHome() {
		return "site"
	}
	return a.Name
}

const home = "home"

func (a App) IsHome() bool { return a.Name == home }

// The Vite config path, relative to the repo ("" = the root one).
func (a App) ViteConfig() string {
	if a.IsHome() {
		return ""
	}
	return a.Name + "/vite.config.js"
}

// Its folder in dist/ ("" = the top, for home).
func (a App) DistDir() string {
	if a.IsHome() {
		return ""
	}
	return a.Name
}

// The repo: the nearest folder upwards from here that has src-dev/go.mod,
// else the one above the platy binary.
func findRepo() (string, error) {
	if dir, err := os.Getwd(); err == nil {
		for {
			if _, err := os.Stat(filepath.Join(dir, "src-dev", "go.mod")); err == nil {
				return dir, nil
			}
			up := filepath.Dir(dir)
			if up == dir {
				break
			}
			dir = up
		}
	}
	if exe, err := os.Executable(); err == nil {
		dir := filepath.Dir(filepath.Dir(exe))
		if _, err := os.Stat(filepath.Join(dir, "src-dev", "go.mod")); err == nil {
			return dir, nil
		}
	}
	return "", errors.New("can't find the repo (a folder with src-dev/go.mod); run platy inside it")
}

// Every app, home first, then the folders alphabetically.
func discoverApps(repo string) ([]App, error) {
	titles := map[string]string{}
	if data, err := os.ReadFile(filepath.Join(repo, "public", "apps.json")); err == nil {
		var list []struct{ Title, URI string }
		if err := json.Unmarshal(data, &list); err != nil {
			return nil, fmt.Errorf("public/apps.json: %w", err)
		}
		for _, e := range list {
			titles[strings.Trim(e.URI, "/")] = e.Title
		}
	}
	apps := []App{{Name: home, Title: "The landing page"}}
	apps[0].Rules = exists(filepath.Join(repo, apps[0].RulesDir(), "firebase.json"))
	entries, err := os.ReadDir(repo)
	if err != nil {
		return nil, err
	}
	for _, e := range entries {
		n := e.Name()
		if !e.IsDir() || n == "node_modules" || n == "dist" || strings.HasPrefix(n, ".") {
			continue
		}
		if !exists(filepath.Join(repo, n, "vite.config.js")) {
			continue
		}
		t := titles[n]
		if t == "" {
			t = n
		}
		apps = append(apps, App{Name: n, Title: t, Rules: exists(filepath.Join(repo, n, "firebase.json"))})
	}
	sort.SliceStable(apps[1:], func(i, j int) bool { return apps[1+i].Name < apps[1+j].Name })
	return apps, nil
}

// A selection of apps: the named ones (in discovery order), or all of them.
type Selection struct {
	Apps []App
	All  bool // every app: the whole site
	all  []App
}

func selectApps(repo string, names []string) (Selection, error) {
	apps, err := discoverApps(repo)
	if err != nil {
		return Selection{}, err
	}
	if len(names) == 0 {
		return Selection{Apps: apps, All: true, all: apps}, nil
	}
	want := map[string]bool{}
	for _, n := range names {
		n = strings.Trim(strings.TrimSpace(n), "/")
		found := false
		for _, a := range apps {
			found = found || a.Name == n
		}
		if !found {
			var valid []string
			for _, a := range apps {
				valid = append(valid, a.Name)
			}
			return Selection{}, fmt.Errorf("no app %q; the apps are: %s", n, strings.Join(valid, ", "))
		}
		want[n] = true
	}
	sel := Selection{all: apps}
	for _, a := range apps {
		if want[a.Name] {
			sel.Apps = append(sel.Apps, a)
		}
	}
	sel.All = len(sel.Apps) == len(apps)
	return sel, nil
}

// Is name (a top-level entry of dist/) some app's folder?
func (s Selection) isAppDir(name string) bool {
	for _, a := range s.all {
		if !a.IsHome() && a.Name == name {
			return true
		}
	}
	return false
}

func exists(path string) bool {
	_, err := os.Stat(path)
	return err == nil
}
