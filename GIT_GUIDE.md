# Working together with Git

| Branch | What is in it |
|---|---|
| `main` | The original project. Only changes after both of you agree |
| `frontend` | The frontend developer's work |
| `backend` | Server, extension logic, shared engine. `web/` is the original |
| `integration` | `backend` + three proposed changes in `web/`. Test here |
| `ui-example` | Historical example screens |
| `completed` | Corrections, account UI, Smart Guard, PostgreSQL support and deployment preparation; review with your teammate before merging |

`node sync-extension.js` creates `extension/shared` and `extension/web`, so ignore merge conflicts in those two folders: solve the real files, then run the script.

## Put it on GitHub the first time

**If you have no repository yet:** create an empty one on GitHub, then:
```
git remote add origin https://github.com/YOUR-NAME/YOUR-REPO.git
git push -u origin main frontend backend integration ui-example
```

**If you already have a repository:** do not push this one over it. Bring the work in as a new branch:
```
cd your-existing-project
git status
git checkout main
git pull
git checkout -b backend
```
`git status` must say "nothing to commit". Now copy these over your project: `server`, `shared`, `tests`, all `.md` files, `package-extension.js`, `.gitignore`, and from `extension` only the `.js` files and `manifest.json`. Do **not** copy `web`. Then:
```
node sync-extension.js
git add -A
git diff --cached --stat
```
There must be **no line that starts with `web/`**. Then `git commit -m "Add backend"` and `git push -u origin backend`.

## Merge the two parts

1. Both of you commit and push your own branch.
2. Get the newest work: `git fetch`
3. `git checkout integration`
4. `git merge origin/backend`
5. See which files both of you changed: `git diff --name-only main...origin/frontend`
   and `git diff --name-only main...origin/backend`. Look carefully at names that are in both lists.
6. `git merge origin/frontend`
7. **If there is a conflict,** VS Code shows both versions. Read both.
   - `web/index.html`, `web/styles.css`: the frontend developer decides
   - `server/`, `extension/*.js`: the backend developer decides
   - `shared/`, `web/app.js`, `web/translations.js`: decide **together**. Often you need lines from both
   - Never click "Accept All" for the whole project
   - Not sure? `git merge --abort` undoes the merge
8. `node sync-extension.js`, then in `server`: `npm install` and `npm test`
9. Try the website and the extension by hand
10. Make a **pull request** from `integration` to `main` on GitHub. Merge it only when both of you approve

Never use `git push --force`. It can delete the other person's work.

**Undo everything:** the original is saved as the tag `original-frontend`. `git diff original-frontend -- web` shows every change to the website.
