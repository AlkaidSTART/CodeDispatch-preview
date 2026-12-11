export default {
  'web/**/*.{ts,tsx}': [
    './web/node_modules/.bin/oxlint -c web/.oxlintrc.json',
    './web/node_modules/.bin/prettier --config web/.prettierrc.json --ignore-path web/.prettierignore --write',
  ],
  'web/**/*.{css,json}': [
    './web/node_modules/.bin/prettier --config web/.prettierrc.json --ignore-path web/.prettierignore --write',
  ],
  'backend/**/*.go': ['gofmt -w'],
}
