package main

import (
	"errors"
	"fmt"
	"os"
	"os/exec"
	"path/filepath"
	"regexp"
	"strconv"
	"strings"

	"github.com/spf13/cobra"
)

// ./p lg mod: the Map Marker mod (lg/mod/), a Fabric client mod for Minecraft
// Java: Ctrl-M posts the place you stand on to the map.
func modCmd() *cobra.Command {
	cmd := &cobra.Command{
		Use:   "mod",
		Short: "Build or install the Map Marker mod (lg/mod/, a Fabric client mod)",
	}
	build := &cobra.Command{
		Use:   "build",
		Short: "Build the mod's jar (bakes in lg/src/firebaseConfig.js)",
		Args:  cobra.NoArgs,
		RunE: func(*cobra.Command, []string) error {
			repo, err := findRepo()
			if err != nil {
				return err
			}
			jar, err := buildMod(repo)
			if err != nil {
				return err
			}
			fmt.Println("Built", jar)
			return nil
		},
	}
	var dir string
	install := &cobra.Command{
		Use:   "install",
		Short: "Build the mod and copy it into your Minecraft mods folder",
		Long: `Builds the mod and copies it into the mods folder (default:
~/.minecraft/mods, or %APPDATA%\.minecraft\mods on Windows), replacing older
copies of it. The game also needs Fabric Loader and Fabric API for 26.4.1.`,
		Args: cobra.NoArgs,
		RunE: func(*cobra.Command, []string) error {
			repo, err := findRepo()
			if err != nil {
				return err
			}
			jar, err := buildMod(repo)
			if err != nil {
				return err
			}
			if dir == "" {
				dir, err = defaultModsDir()
				if err != nil {
					return err
				}
			}
			if err := os.MkdirAll(dir, 0o755); err != nil {
				return err
			}
			old, _ := filepath.Glob(filepath.Join(dir, "lgmap-*.jar"))
			for _, f := range old {
				os.Remove(f)
			}
			data, err := os.ReadFile(jar)
			if err != nil {
				return err
			}
			dst := filepath.Join(dir, filepath.Base(jar))
			if err := os.WriteFile(dst, data, 0o644); err != nil {
				return err
			}
			fmt.Println("Installed", dst)
			return nil
		},
	}
	install.Flags().StringVar(&dir, "dir", "", "the mods folder (default: the .minecraft one)")
	cmd.AddCommand(build, install)
	return cmd
}

// buildMod writes the mod's Firebase settings from lg/src/firebaseConfig.js
// (lgmap-firebase.json, git-ignored) and runs Gradle with a Java 25+.
func buildMod(repo string) (string, error) {
	modDir := filepath.Join(repo, "lg", "mod")
	cfg, err := output(repo, "node", "-e",
		"import('./lg/src/firebaseConfig.js').then(m => console.log(JSON.stringify({apiKey: m.default.apiKey || '', databaseURL: m.default.databaseURL || ''})))")
	if err != nil {
		return "", fmt.Errorf("reading lg/src/firebaseConfig.js failed: %w", err)
	}
	if strings.Contains(cfg, `"apiKey":""`) {
		fmt.Println("Note: lg/src/firebaseConfig.js is empty, so this mod can't post (set up lg-world first).")
	}
	res := filepath.Join(modDir, "src", "main", "resources", "lgmap-firebase.json")
	if err := os.WriteFile(res, []byte(cfg+"\n"), 0o644); err != nil {
		return "", err
	}
	javaHome, err := findJava25()
	if err != nil {
		return "", err
	}
	gradlew := "./gradlew"
	if os.PathSeparator == '\\' {
		gradlew = "gradlew.bat"
	}
	fmt.Println("Building the Map Marker mod (Gradle; the first build downloads Minecraft, so it takes a while).")
	cmd := exec.Command(gradlew, "--no-daemon", "-q", "build")
	cmd.Dir = modDir
	cmd.Env = append(os.Environ(), "JAVA_HOME="+javaHome)
	cmd.Stdout, cmd.Stderr = os.Stdout, os.Stderr
	if err := cmd.Run(); err != nil {
		return "", fmt.Errorf("building the mod failed: %w", err)
	}
	jars, _ := filepath.Glob(filepath.Join(modDir, "build", "libs", "lgmap-*.jar"))
	for _, j := range jars {
		if !strings.HasSuffix(j, "-sources.jar") {
			return j, nil
		}
	}
	return "", errors.New("the build made no lg/mod/build/libs/lgmap-*.jar")
}

var javaVersion = regexp.MustCompile(`version "(\d+)`)

// findJava25: Minecraft 26.x and its Gradle plugin need Java 25 or newer.
// JAVA_HOME if it's new enough, else the java on the PATH.
func findJava25() (string, error) {
	var tried []string
	candidates := []string{os.Getenv("JAVA_HOME")}
	if p, err := exec.LookPath("java"); err == nil {
		if real, err := filepath.EvalSymlinks(p); err == nil {
			candidates = append(candidates, filepath.Dir(filepath.Dir(real)))
		}
	}
	for _, home := range candidates {
		if home == "" {
			continue
		}
		out, err := exec.Command(filepath.Join(home, "bin", "java"), "-version").CombinedOutput()
		if err != nil {
			continue
		}
		m := javaVersion.FindStringSubmatch(string(out))
		if m == nil {
			continue
		}
		if v, _ := strconv.Atoi(m[1]); v >= 25 {
			return home, nil
		}
		tried = append(tried, home+" (Java "+m[1]+")")
	}
	return "", fmt.Errorf("the mod needs Java 25 or newer; found only: %s", strings.Join(tried, ", "))
}

func defaultModsDir() (string, error) {
	if appData := os.Getenv("APPDATA"); appData != "" {
		return filepath.Join(appData, ".minecraft", "mods"), nil
	}
	home, err := os.UserHomeDir()
	if err != nil {
		return "", err
	}
	if _, err := os.Stat(filepath.Join(home, "Library", "Application Support", "minecraft")); err == nil {
		return filepath.Join(home, "Library", "Application Support", "minecraft", "mods"), nil
	}
	return filepath.Join(home, ".minecraft", "mods"), nil
}
