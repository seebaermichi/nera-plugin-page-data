# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.0.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [1.0.0] - Unreleased

### Added

-   First release. A page names YAML data files with `page_data:` (a name or a list of names), and the plugin loads each from the site's `data/` folder (`folders.data` in `config/app.yaml` overrides it) into `meta.data.<name>`. Optional `config/page-data.yaml` sets the frontmatter key (`frontmatter_key`, default `page_data`) and the meta property (`meta_property_name`, default `data`).
