# Contributing to Gantt AI

Thanks for helping out!

## Getting started

```bash
npm install
npx neu update
npx neu run
```

Press **Ctrl+Shift+D** in the app to enable debug mode (verbose logs in the app data folder, `logs/app.log`).

## Guidelines

- **Bugs**: open an issue with your provider (Azure DevOps, Jira…), OS, app version and steps to reproduce.
  Please never paste access tokens or your organisation's work-item data.
- **New providers**: add a module in `resources/js/` modelled on an existing one (e.g. `linear.js`)
  and register it in `providers.js`. Provider-specific logic must stay inside its module.
- **Translations**: UI strings live in `resources/js/i18n.js`.
- **Docs**: the documentation is in English, with Italian versions in [docs/it/](docs/it/). If you change
  a document that has an Italian twin, update it too (or mention it in the PR so a maintainer can).
- **Pull requests**: keep them focused. Add an entry to `docs/RELEASE_NOTES.md` describing the change
  for end users.

## License

By contributing you agree that your contributions are licensed under the [MIT License](LICENSE).
