# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.0.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [1.1.0] - 2026-12-01

### Changed

-   Requires Node.js 22.12.0 or later (was `^20.19.0 || >=22.0.0`), the floor `@nera-static/core` already documents.
-   Config reading, warnings, value checks and the site's languages come from `@nera-static/plugin-utils` (`^1.10.0`), the helpers every Nera plugin shares. The `meta.data.<name>` output and the warning texts are unchanged.
-   README follows the shared plugin outline: `nera add page-data` under Installation, a new Generated Output section with the `meta.data` shape, Plugin order under Compatibility, and the language-code limit under Known limitations.

### Fixed

-   An inherited key such as `constructor:` in `config/page-data.yaml` now prints the "ignoring unknown key" warning and is left out of the config, like any other unknown key.
-   A date set as `data:` in a page's frontmatter (or as the configured `meta_property_name`) is kept and warned about like any other non-mapping value; before, it was replaced by the loaded data files.

## [1.0.1] - 2026-11-27

### Fixed

-   README: Installation says there is nothing to register, that a page without `page_data:` passes through unchanged, and that a data file is read only when a page names it.

## [1.0.0] - 2026-11-27

### Added

-   First release. A page names YAML data files with `page_data:` (a name or a list of names), and the plugin loads each from the site's `data/` folder (`folders.data` in `config/app.yaml` overrides it) into `meta.data.<name>`. `.yaml` is tried before `.yml`; a name may point into a subfolder (`lists/themes` → `meta.data['lists/themes']`), and names that are absolute, contain `..` or leave the data folder are refused.
-   Language maps: a mapping whose keys are all languages of the site (`lang` plus the keys of `translations` in `config/app.yaml`) is resolved to the page's language at any depth, falling back to the site language with one warning per file, field and language.
-   Each data file is read and parsed once per build. A missing file, invalid YAML (with its line) or a refused name prints a warning naming the page and the file, and the build goes on without that key.
-   An existing `data:` mapping in the frontmatter is merged into; any other `data:` value is kept, with a warning, and nothing is loaded into it.
-   Optional `config/page-data.yaml` sets the frontmatter key (`frontmatter_key`, default `page_data`) and the meta property (`meta_property_name`, default `data`).
