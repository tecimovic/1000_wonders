package main

import (
	"encoding/json"
	"errors"
	"fmt"
	"regexp"
	"sort"
	"time"

	"github.com/spf13/cobra"
)

// ./p lg allow: the map's allow-list (allow/<uid> in the lg-world database):
// who may post places from the game with the Map Marker mod. The mod shows a
// player his uid ("Copy my id") until he's on the list.
func allowCmd() *cobra.Command {
	cmd := &cobra.Command{
		Use:   "allow",
		Short: "The map's allow-list: who may post places from the game (lg)",
		Long: `Manages allow/<uid> in the lg-world database (the project in
lg/src/firebaseConfig.js), with your firebase-tools login: the uids of the
Map Marker mods that may post places. A player finds his uid in the mod's
"Mark this place" screen ("Copy my id").`,
	}
	list := &cobra.Command{
		Use:   "list",
		Short: "Show who's on the allow-list",
		Args:  cobra.NoArgs,
		RunE: func(*cobra.Command, []string) error {
			repo, project, err := lgProject()
			if err != nil {
				return err
			}
			out, err := output(repo, "npx", "-y", firebase, "database:get", "/allow", "--project", project)
			if err != nil {
				return fmt.Errorf("reading the allow-list failed (logged in?): %w", err)
			}
			var allow map[string]struct {
				Name string `json:"name"`
				At   int64  `json:"at"`
			}
			if err := json.Unmarshal([]byte(out), &allow); err != nil {
				return fmt.Errorf("unexpected answer from firebase-tools: %s", out)
			}
			if len(allow) == 0 {
				fmt.Println("Nobody is on the allow-list yet.")
				return nil
			}
			uids := make([]string, 0, len(allow))
			for uid := range allow {
				uids = append(uids, uid)
			}
			sort.Slice(uids, func(i, j int) bool { return allow[uids[i]].Name < allow[uids[j]].Name })
			for _, uid := range uids {
				e := allow[uid]
				when := ""
				if e.At > 0 {
					when = time.UnixMilli(e.At).Format("2006-01-02")
				}
				fmt.Printf("%-30s %-20s %s\n", uid, e.Name, when)
			}
			return nil
		},
	}
	add := &cobra.Command{
		Use:   "add <uid> <name>",
		Short: "Let a mod post places (name: who it is, for you)",
		Args:  cobra.ExactArgs(2),
		RunE: func(_ *cobra.Command, args []string) error {
			if err := checkUID(args[0]); err != nil {
				return err
			}
			repo, project, err := lgProject()
			if err != nil {
				return err
			}
			entry, _ := json.Marshal(map[string]any{"name": args[1], "at": time.Now().UnixMilli()})
			if err := run(repo, nil, "npx", "-y", firebase, "database:set", "/allow/"+args[0],
				"--data", string(entry), "--force", "--project", project); err != nil {
				return fmt.Errorf("adding %s failed (logged in?)", args[0])
			}
			fmt.Printf("%s (%s) may post places now.\n", args[0], args[1])
			return nil
		},
	}
	remove := &cobra.Command{
		Use:   "remove <uid>",
		Short: "Take a mod off the allow-list (its places stay)",
		Args:  cobra.ExactArgs(1),
		RunE: func(_ *cobra.Command, args []string) error {
			if err := checkUID(args[0]); err != nil {
				return err
			}
			repo, project, err := lgProject()
			if err != nil {
				return err
			}
			if err := run(repo, nil, "npx", "-y", firebase, "database:remove", "/allow/"+args[0],
				"--force", "--project", project); err != nil {
				return fmt.Errorf("removing %s failed (logged in?)", args[0])
			}
			fmt.Printf("%s may no longer post places.\n", args[0])
			return nil
		},
	}
	cmd.AddCommand(list, add, remove)
	return cmd
}

var uidPattern = regexp.MustCompile(`^[A-Za-z0-9_-]{6,128}$`)

func checkUID(uid string) error {
	if !uidPattern.MatchString(uid) {
		return fmt.Errorf("%q doesn't look like a uid (copy it from the mod's \"Copy my id\")", uid)
	}
	return nil
}

func lgProject() (string, string, error) {
	repo, err := findRepo()
	if err != nil {
		return "", "", err
	}
	project, err := firebaseProject(repo, "lg")
	if err != nil {
		return "", "", err
	}
	if project == "" {
		return "", "", errors.New("lg/src/firebaseConfig.js has no projectId yet: set up lg-world first (lg/doc/firebase-setup.md)")
	}
	return repo, project, nil
}
