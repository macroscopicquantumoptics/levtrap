# Versions and releases

## The build string

Every build of the page names the code it was built from, for example
`0.1.0+c48e3c4`:

- `0.1.0` is the package version in `pyproject.toml` (and
  `levtrap.__version__`);
- `c48e3c4` is the start of the git commit it was built from;
- `.dirty` at the end (`0.1.0+c48e3c4.dirty`) means the build had
  uncommitted changes, so the commit alone is not the same code. CI never
  builds that way.

`app/scripts/version.ts` makes it. `npm run wheel` (`app/scripts/stage-wheel.mjs`)
writes it into `wheels/manifest.json` beside the wheel, as `version`, with
the full `commit`. `next.config.ts` bakes the manifest's into the page, so
the page and the engine it loads name the same build. On the website,
`pages.yml` builds the wheel from the commit it deploys and stages it just
before it builds the page. With no wheel staged (`npm run dev`, the local
engine), the page takes the build string from git. Without git it has only
the version from `pyproject.toml`, and Help says "levtrap 0.1.0, development
build (no commit)", so it does not look like a release.

Where it shows:

- **Help → About**: the page's build string, and the engine's.
- **Results as CSV**: the first line, `# levtrap 0.1.0+c48e3c4, computed
  2026-12-01T09:30:00.000Z`. pandas reads the rest with
  `pd.read_csv(path, comment="#")`. A preset's numbers are recorded, not
  computed on the page; their line says so and gives the version they were
  recorded with, without a time.
- **Plot CSVs**: the first line says where the plotted numbers came from,
  as the results CSV does (the build that computed them and when, or the
  preset's recording), then when the file was written:
  `# levtrap 0.1.0+c48e3c4, computed 2026-12-01T09:30:00.000Z; exported 2026-12-01T09:31:12.000Z`.
- **The local Python engine** (`?backend=local`) has no build string:
  exports name its package version, `0.1.0 (local Python engine)`.
- **Results as JSON**: `result.engine` is the build string and
  `result.computed` the time (ISO 8601). A recorded result has
  `result.recorded: true` and no time. `levtrap` is the page's build.
- **Copy as Python**: a build between releases is not on PyPI, so the snippet installs
  the commit: `pip install "git+https://github.com/macroscopicquantumoptics/levtrap@<commit>"`.
  The same code gives the same numbers.
- **Report a problem**: the issue's text has the build string and the
  commit.

To find the code behind a build string, take the commit after the `+`:

```bash
git rev-parse c48e3c4      # the full commit, in a clone of the repository
pip install "git+https://github.com/macroscopicquantumoptics/levtrap@<full commit>"
```

## Tagging a release

A release is a commit on `main` with a tag that names its version, so the
version alone names the code:

1. Set the version in `pyproject.toml` and in `src/levtrap/__init__.py`
   (`__version__`), and `version` in `CITATION.cff`;
   `app/scripts/version.test.ts` and `tests/test_citation.py` check they agree.
   Commit this on `main` (through a pull request, as usual).
2. Wait for `pages.yml` to deploy that commit. Help → About then shows
   `levtrap <version>+<commit>`.
3. Tag the commit and push the tag:

   ```bash
   git tag -a v0.2.0 -m "levtrap 0.2.0" <commit>
   git push origin v0.2.0
   ```

4. On GitHub, make a release from the tag, and say what changed.
   Publishing it runs `.github/workflows/release.yml`: it checks that the
   tag is `v` + the version in `pyproject.toml`, builds the wheel and the
   sdist, checks them (`twine check`, and the wheel installed on its own
   solves the default setup) and uploads them to PyPI. Zenodo, once
   switched on (below), archives the release and gives it a DOI.

After that, `pip install levtrap==0.2.0` (or
`pip install "git+https://github.com/macroscopicquantumoptics/levtrap@v0.2.0"`)
installs the release. A PyPI version cannot be uploaded twice: a fix is a
new version.

### PyPI, once

The upload uses PyPI's trusted publishing, so no token is kept in the
repository. Before the first release, an owner of the PyPI account that
will own the project adds a pending trusted publisher
(pypi.org → Your account → Publishing): owner `macroscopicquantumoptics`,
repository `levtrap`, workflow `release.yml`, environment `pypi`. On
GitHub, Settings → Environments can add an environment `pypi` with
required reviewers, so each upload waits for a person. Running the
workflow by hand (Actions → release → Run workflow) builds and checks the
distributions without uploading them. Builds between releases keep the last version with
their own commit: `0.2.0+<commit>`.

### Zenodo, once (a DOI for each release, #112)

Zenodo archives each GitHub release and gives it a DOI, plus one "concept"
DOI that always resolves to the latest version. It reads the metadata from
`.zenodo.json` (authors, licence, the OTT paper it is derived from);
`tests/test_citation.py` keeps that file in step with `CITATION.cff`.

1. An owner of the `macroscopicquantumoptics` organisation signs in at
   zenodo.org with GitHub and lets Zenodo's GitHub app see the
   organisation (GitHub → Settings → Applications, or the organisation's
   third-party access settings).
2. On zenodo.org → GitHub, switch `macroscopicquantumoptics/levtrap` on.
3. Make the next release as above. Zenodo then makes its record; it shows
   the version DOI and the concept DOI.
4. In a pull request, add the concept DOI: `doi: 10.5281/zenodo.<id>` in
   `CITATION.cff`, `doi = {10.5281/zenodo.<id>}` in the README's BibTeX,
   and replace the README's "there is none yet" with the DOI badge
   Zenodo offers.

Zenodo only sees releases made after the switch: an earlier one needs a
new release (or a manual upload on Zenodo).
