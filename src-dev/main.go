// platy: the dev/build/deploy tool of platycore.com. Run it through ../p,
// which compiles it first: `./p build`, `./p deploy --app fp`, `./p apps`.
package main

import (
	"fmt"
	"os"

	"github.com/spf13/cobra"
)

func main() {
	root := &cobra.Command{
		Use:           "platy",
		Short:         "Builds and deploys platycore.com (run it as ./p)",
		SilenceUsage:  true,
		SilenceErrors: true,
	}
	root.AddCommand(appsCmd(), buildCmd(), deployCmd(), lgCmd())
	if err := root.Execute(); err != nil {
		fmt.Fprintln(os.Stderr, "Error:", err)
		os.Exit(1)
	}
}

// --app, shared by build and deploy: repeatable (--app fp --app zw) or
// comma-separated (--app fp,zw). None means every app.
func addAppFlag(cmd *cobra.Command, names *[]string) {
	cmd.Flags().StringSliceVarP(names, "app", "a", nil,
		"only this app (repeatable or comma-separated; see ./p apps); default: all")
	cmd.RegisterFlagCompletionFunc("app", func(*cobra.Command, []string, string) ([]string, cobra.ShellCompDirective) {
		repo, err := findRepo()
		if err != nil {
			return nil, cobra.ShellCompDirectiveError
		}
		apps, err := discoverApps(repo)
		if err != nil {
			return nil, cobra.ShellCompDirectiveError
		}
		var out []string
		for _, a := range apps {
			out = append(out, a.Name+"\t"+a.Title)
		}
		return out, cobra.ShellCompDirectiveNoFileComp
	})
}

func appsCmd() *cobra.Command {
	return &cobra.Command{
		Use:   "apps",
		Short: "List the apps that --app accepts",
		Args:  cobra.NoArgs,
		RunE: func(*cobra.Command, []string) error {
			repo, err := findRepo()
			if err != nil {
				return err
			}
			apps, err := discoverApps(repo)
			if err != nil {
				return err
			}
			for _, a := range apps {
				extra := ""
				if a.Rules {
					extra = "  (+ Firebase database rules)"
				}
				fmt.Printf("%-8s %s%s\n", a.Name, a.Title, extra)
			}
			return nil
		},
	}
}

func buildCmd() *cobra.Command {
	var names []string
	cmd := &cobra.Command{
		Use:   "build",
		Short: "Build every app (or only --app <x>) into dist/",
		Long: `Builds the landing page and every app into dist/, and checks that every
app in public/apps.json got its index.html. With --app, builds only those
apps (dist/<app>/; "home" is the landing page, the files at dist/'s top).`,
		Args: cobra.NoArgs,
		RunE: func(*cobra.Command, []string) error {
			repo, err := findRepo()
			if err != nil {
				return err
			}
			sel, err := selectApps(repo, names)
			if err != nil {
				return err
			}
			return build(repo, sel)
		},
	}
	addAppFlag(cmd, &names)
	return cmd
}

func deployCmd() *cobra.Command {
	var names []string
	var opt deployOptions
	cmd := &cobra.Command{
		Use:   "deploy",
		Short: "Build, test and publish the database rules, then FTP-upload (all, or only --app <x>)",
		Long: `Deploys platycore.com: builds, then for each app with Firebase database
rules (home, zw, fp, lg) tests them in the emulator and publishes them to
the app's Firebase project, writes the app's data if it has any (lg: the
lg/places.json into an empty database), and only then uploads dist/ by FTP. Deploying lg also
builds the Map Marker mod and publishes it as /lg/lgmap.jar (needs Java 25+;
--no-mod skips that). Any failure stops it
before the upload, so new code never meets old rules.

With --app, all of that happens only for those apps: only their build, their
rules and their folder on the server (dist/<app>/; "home" uploads the
landing page's files).

Needs DG_FTP_USERNAME and DG_FTP_PASSWORD, Java (for the rules tests) and a
one-time "npx firebase-tools@16.0.0 login". SKIP_<APP>_RULES=1 (e.g.
SKIP_ZW_RULES=1) skips one app's rules; --no-firebase-deploy skips all
Firebase work and deploys only the web app.`,
		Args: cobra.NoArgs,
		RunE: func(*cobra.Command, []string) error {
			repo, err := findRepo()
			if err != nil {
				return err
			}
			sel, err := selectApps(repo, names)
			if err != nil {
				return err
			}
			return deploy(repo, sel, opt)
		},
	}
	addAppFlag(cmd, &names)
	cmd.Flags().BoolVar(&opt.noFirebase, "no-firebase-deploy", false,
		"deploy only the web app: no Firebase rules tests, rules or data")
	cmd.Flags().BoolVar(&opt.noMod, "no-mod", false,
		"with lg: don't rebuild the Map Marker mod (the server keeps its /lg/lgmap.jar)")
	cmd.Flags().BoolVarP(&opt.dryRun, "dry-run", "n", false, "only show what would be done (builds nothing, publishes nothing, uploads nothing)")
	return cmd
}
