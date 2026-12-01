# @nera-static/plugin-page-data

[![Test](https://github.com/seebaermichi/nera-plugin-page-data/actions/workflows/test.yml/badge.svg)](https://github.com/seebaermichi/nera-plugin-page-data/actions/workflows/test.yml)
[![npm version](https://img.shields.io/npm/v/@nera-static/plugin-page-data)](https://www.npmjs.com/package/@nera-static/plugin-page-data)

A plugin for the [Nera](https://github.com/seebaermichi/nera) static site generator that loads YAML data files into a page's `meta.data`, with translated fields resolved to the page's language. Lists such as a catalog of themes live once in a data file instead of in the frontmatter of every language's page.

📖 **Documentation:** [nera.js.org](https://nera.js.org)

## ✨ Features

- A page names one or more data files with `page_data:` and reads them as `meta.data.<name>`
- Data files live in the site's `data/` folder (`folders.data` in `config/app.yaml` moves it)
- Translated fields are language maps (`{ en, de, es }`), resolved to the page's language at any depth, with a fallback to the site language
- Each file is read once per build, however many pages name it
- A missing or broken file prints a warning naming the page and the file; the build goes on
- No templates, no files written: the plugin only adds `meta.data` to pages

## 🚀 Installation

```bash
nera add page-data
```

`nera add` installs the package and copies `config/page-data.yaml` into your site. By hand:

```bash
npm install @nera-static/plugin-page-data
```

Nera detects the plugin on the next `nera build`. No configuration is needed.

There is nothing to register: Nera loads every `@nera-static/plugin-*` dependency of your site. A page without `page_data:` in its frontmatter passes through unchanged, and a data file is read only when a page names it, so installing the plugin changes no existing page.

## 🧩 Usage

Put a data file into the `data/` folder at the root of your site:

```yaml
# data/themes.yaml
- name: Plain
  package: '@nera-static/theme-blog'
  audience:
    en: A plain, general-purpose blog.
    de: Ein schlichter Blog für alles.
    es: Un blog sencillo para todo.
- name: Stack
  package: '@nera-static/theme-stack'
  audience:
    en: A blog for developers.
    de: Ein Blog für Entwickler.
```

Name it in the frontmatter of the page that needs it, without the extension:

```markdown
---
layout: layout.pug
title: Themes
page_data: themes
---
```

`page_data` takes a single name or a list of names: `page_data: [themes, starters]` sets `meta.data.themes` and `meta.data.starters`. `data/<name>.yaml` is tried first, then `data/<name>.yml`.

The page's template reads the data from `meta.data`:

```pug
doctype html
html(lang=meta.lang || app.lang)
  body
    main!= content
    if meta.data && meta.data.themes
      ul.themes
        each theme in meta.data.themes
          li
            strong= theme.name
            span= theme.audience
```

The `page_data` value itself stays in `meta` as you wrote it. A page without `page_data` gets no `meta.data` from the plugin.

### Names and subfolders

A name may point into a subfolder of the data folder: `page_data: lists/themes` loads `data/lists/themes.yaml`. The key in `meta.data` is the name exactly as written (trimmed), so that data lands in `meta.data['lists/themes']`, which Pug reads with brackets:

```pug
ul.themes
  each theme in meta.data['lists/themes']
    li
      strong= theme.name
      span= theme.audience
```

Likewise `./themes` lands in `meta.data['./themes']`, not in `meta.data.themes`. Prefer plain names without folders or `./`, so the template can write `meta.data.themes`.

A name that is absolute (`/etc/x`), contains `..`, or points outside the data folder is refused with a warning and nothing is read.

### Another data folder

Set `folders.data` in `config/app.yaml`, relative to the site root:

```yaml
folders:
    data: content/data
```

## ⚙️ Configuration

Every key is optional, and `config/page-data.yaml` itself is optional. The package ships the file with its defaults (`node_modules/@nera-static/plugin-page-data/config/page-data.yaml`); copy it into your site's `config/` folder to change them:

```yaml
# The frontmatter key a page names its data files with.
frontmatter_key: page_data

# The meta property the loaded files land in: meta.data.<name>.
meta_property_name: data
```

| Key | Type | Default | Invalid value |
| --- | --- | --- | --- |
| `frontmatter_key` | string | `page_data` | not a non-empty string → warning, default used |
| `meta_property_name` | string | `data` | not a non-empty string → warning, default used |

An unknown key prints a warning and is ignored. The data folder is not a key of this file but `folders.data` in `config/app.yaml` (default `data`).

## Translated fields: language maps

A data file exists once for all languages. A field that differs per language is a **language map**: a mapping whose keys are languages of your site, like `audience` above. The plugin replaces every language map with the value for the page's language (`lang` in the frontmatter, else `lang` from `config/app.yaml`). Fields that are the same in every language, such as `name` and `package`, are written once.

The languages of your site are `lang` and the keys of `translations` in `config/app.yaml`:

```yaml
lang: en
translations:
    en: {}
    de: {}
    es: {}
```

With that site, the German page (`lang: de`) of the example renders `Ein schlichter Blog für alles.` and `Ein Blog für Entwickler.`.

- A mapping counts as a language map only when **every** key is a language of the site. A mapping with any other key, such as `{ en: …, url: … }`, is left as it is.
- A language map may leave languages out. When the page's language is missing (or empty, `es:` with no value), the value for the site language (`lang` in `config/app.yaml`) is used, and the build prints one warning per file, field and language, however many pages and list entries hit it. In the example, the Spanish page shows `A blog for developers.` for Stack and warns:

  ```text
  ⚠️ plugin-page-data: /es/index.html: data/themes.yaml: themes[].audience has no "es" value, using "en" — add the "es" translation
  ```

- When the site language is missing too, the field is left empty and the warning says so.
- Language maps are resolved at any depth: inside lists, lists of objects and nested mappings.

## Existing `meta.data` in the frontmatter

A page that already sets `data:` in its frontmatter keeps it: as long as it is a mapping, the loaded files are added to it, and a loaded file replaces a frontmatter key of the same name (with a warning). When `data:` is anything else, such as a string, a list or a date, it is kept as it is, nothing is loaded, and the build prints a warning; rename that key, or set `meta_property_name` (see Configuration above).

## 📊 Generated Output

The plugin writes no files and adds nothing to `app`. Each page whose frontmatter names data files gets `meta.data`: a mapping with one key per name, exactly as written (trimmed), holding the file's content with every language map resolved to the page's language. For the German page (`lang: de`) of the example in Usage:

```js
meta.page_data // 'themes', as written in the frontmatter
meta.data = {
    themes: [
        { name: 'Plain', package: '@nera-static/theme-blog', audience: 'Ein schlichter Blog für alles.' },
        { name: 'Stack', package: '@nera-static/theme-stack', audience: 'Ein Blog für Entwickler.' },
    ],
}
```

- A file that cannot be loaded (missing, invalid YAML, a name that is not allowed) is left out of `meta.data`, with a warning.
- An empty data file, or one holding only comments, is a valid, empty data set: `meta.data.<name>` is `null`, without a warning.
- A `data:` mapping already set in the frontmatter keeps its other keys (see [Existing `meta.data` in the frontmatter](#existing-metadata-in-the-frontmatter)).
- A page without `page_data` is returned unchanged.
- `frontmatter_key` and `meta_property_name` in `config/page-data.yaml` rename `page_data` and `meta.data`.

## ⚠️ Warnings

Every warning starts with `⚠️ plugin-page-data:` and names the page and what to do. None of them stops the build: a file that cannot be loaded is left out of `meta.data`, and the page renders without it.

| Situation | Example |
| --- | --- |
| The file does not exist | `/missing.html: data file data/nope.yaml not found (also tried .yml) — create it or fix the name "nope"` |
| The file is not valid YAML | `/index.html: invalid YAML in data/themes.yaml at line 3: … — fix the file` |
| The name is not allowed | `/index.html: data file name "../secret" is not allowed — use a name inside data/, without ".." or a leading "/"` |
| A translation is missing | `/es/index.html: data/themes.yaml: themes[].audience has no "es" value, using "en" — add the "es" translation` |
| `page_data` is empty or not a name or list | `/index.html: page_data is empty — write e.g. "page_data: themes"` |
| `meta.data` is set to a non-mapping | `/index.html: meta.data is already set to "x", so page_data is not loaded — …` |

To turn these warnings into errors before you publish, run `nera validate` (see below).

## Known limitations

- A real field whose name is a language code of your site (a field `de:` on a site with German) is read as a language map too.

## 🧩 Compatibility

The plugin is delivered together with its tooling:

- **`@nera-static/nera` 1.30.0 or later**, whose `nera dev` rebuilds the site when a file in the data folder changes, and whose `nera validate` and `nera check` bring the rules below.
- **`@nera-static/validate` 1.9.0 or later** (`nera validate`), which checks the `page_data` of every page and its data files: `page-data-type` (`page_data` is not a name or a list of names), `page-data-missing` (a data file is not found, or its name is not allowed) and `page-data-invalid` (a data file is not valid YAML) are errors; `page-data-language` (a language map lacks one of the site's languages) is a warning.
- Developed and tested against `@nera-static/core` 4.19.1.
- Node.js 22.12.0 or later, like `@nera-static/core`.

Plugins run in alphabetical order by default. When another plugin reads `meta.data` from pages, list this plugin under `start:` in `config/plugin-order.yaml`, so the data is there when that plugin runs:

```yaml
plugin-order:
    - start:
          - plugin-page-data
```

Templates need nothing of this: they render after every plugin has run.

## 🧪 Development

```bash
npm install
npx vitest run
npm run lint
```

`npm run test:watch` runs Vitest in watch mode. `npm run lint` runs [`nera-stan`](https://www.npmjs.com/package/@nera-static/stan), the Nera style check. The integration test builds a throwaway en/de/es site with the real `@nera-static/core` in a temp directory, from the data file, frontmatter and layout shown above.

## 🤝 Contributing

See the [Nera contributing guide](https://github.com/seebaermichi/nera/blob/main/CONTRIBUTING.md) and the [style guide](https://nera.js.org/docs/style-guide/).

## 📦 License

MIT, see [LICENSE](LICENSE).
