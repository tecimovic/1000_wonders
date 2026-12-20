package main

import (
	"github.com/spf13/cobra"
)

// ./p lg: the World of 1000 Wonders map's own commands: the places.json
// backup (download, upload), the allow-list and the Map Marker mod.
func lgCmd() *cobra.Command {
	cmd := &cobra.Command{
		Use:   "lg",
		Short: "The map (World of 1000 Wonders): places.json backup, allow-list, Map Marker mod",
	}
	cmd.AddCommand(syncCmd("download", "Write the lg-world database's places into lg/places.json (the backup)",
		`Reads every place from the lg-world database and writes lg/places.json:
places it already had keep their order, new ones (posted from the game) come
at the end of their dimension, with their id, who, by and at. Refuses to
replace a non-empty file with an empty database. git diff lg/places.json
shows what changed.`))
	cmd.AddCommand(syncCmd("upload", "Write lg/places.json into the lg-world database (on top of it)",
		`Writes every place in lg/places.json into the lg-world database, replacing
what it has under the same id; removes the places entered in places.json
(ids s-...) that are no longer in it; adds its types to meta/types. Places
posted from the game that the file doesn't have (posted since your last
download) are kept and listed: "./p lg download" brings them in, the
Firebase console deletes them. A malformed places.json is refused, with
every problem listed.`))
	cmd.AddCommand(allowCmd(), modCmd())
	return cmd
}

func syncCmd(what, short, long string) *cobra.Command {
	var dryRun bool
	c := &cobra.Command{
		Use:   what,
		Short: short,
		Long:  long,
		Args:  cobra.NoArgs,
		RunE: func(*cobra.Command, []string) error {
			repo, project, err := lgProject()
			if err != nil {
				return err
			}
			args := []string{"lg/scripts/sync.mjs", what, "--project", project}
			if dryRun {
				args = append(args, "--dry-run")
			}
			return run(repo, nil, "node", args...)
		},
	}
	c.Flags().BoolVarP(&dryRun, "dry-run", "n", false, "only say what would change")
	return c
}
