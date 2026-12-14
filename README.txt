CLAUDE APP FINDER
=================

A free search engine for open-source projects built for Claude, grouped by type.
From enialle.

What is in this folder
----------------------
site\index.html       The page itself. Double-click it to open it in a browser.
site\finder-core.js   The search, sorting and card-writing logic the page uses.
site\apps.json        The list of projects the page searches.
site\meta.json        The types, their counts and the date the list was collected.
site\apps.js          The same list, used when the page is opened straight from disk.
collect.mjs           Collects the projects from GitHub.
build.mjs             Sorts them into types and writes the files in site\.
test\                 The automated tests.
.github\workflows\    Tells GitHub to run the tests and publish the page.
raw\                  What collect.mjs downloaded.

What gets listed
----------------
Every public GitHub project that
  - mentions Claude in its name, description or topics and has 10 or more stars
    (or mentions Anthropic and has 20 or more stars),
  - has an open-source licence on file, and
  - is about the AI assistant (projects about people named Claude are dropped).

Projects with fewer than 10 stars are left out. There are over 700,000 of
them and most are personal experiments.

Types are assigned by a set of word rules near the top of build.mjs. To move a
kind of project to a different type, change the words there and run build.mjs.

How the list stays current
--------------------------
The public page updates itself every week. Each Monday GitHub collects a fresh
catalogue, rebuilds it and runs every test. If they all pass, the new catalogue
goes on the public page and is saved back into this repository. If any test
fails, nothing changes and the page keeps its last good catalogue.

To refresh by hand instead:
1. Delete the raw folder (otherwise the old download is reused).
2. Run:  node collect.mjs     (about 25 minutes; faster if the GitHub CLI is signed in)
3. Run:  node build.mjs
4. Run:  node --test "test/*.test.mjs"
5. Commit and push. The page is published once the tests pass on GitHub.

Tests
-----
Run every test:  node --test "test/*.test.mjs"

  search.test.mjs     what a search returns and in what order
  cards.test.mjs      how a project is written on the page; hostile text stays harmless
  types.test.mjs      which type a project lands in, and which projects are left out
  collector.test.mjs  the collector's star bands have no gaps
  data.test.mjs       every line of the built catalogue
  page.test.mjs       the page itself, used the way a visitor would

The tests need nothing installed except Node 22 or newer.

On GitHub the tests run by themselves (.github/workflows):
  - on every change and every pull request, on Windows and Linux,
  - once a day,
  - and before the page is published. Every Monday a fresh catalogue is
    collected, rebuilt and tested. It goes public only if every test passes;
    otherwise the public page keeps its last good version.

Not made, reviewed or endorsed by Anthropic.
