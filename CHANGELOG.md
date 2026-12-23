# Changelog

## [0.7.0](https://github.com/yepifantsev/job-search-automated/compare/v0.6.0...v0.7.0) (2026-12-23)

### Features

* add salary range extraction, Pay column, and non-US remote region filter ([7d1b023](https://github.com/yepifantsev/job-search-automated/commit/7d1b023cd55887ae918c5b3a458bd7946f3086bd))

### Bug Fixes

* update logic to exclude other countries for now ([bd5ab56](https://github.com/yepifantsev/job-search-automated/commit/bd5ab5619a3266344ec3099a3bb564732287c187))

## [0.6.0](https://github.com/yepifantsev/job-search-automated/compare/v0.5.0...v0.6.0) (2026-12-23)

### Features

* add application Q&A assistant, job description storage, and compact PDF names ([3f9c0b0](https://github.com/yepifantsev/job-search-automated/commit/3f9c0b01aed7b9993c9fbb6287f1e54fe7b50e10))

### Bug Fixes

* clean repetitive role titles in Workday ([e767f9c](https://github.com/yepifantsev/job-search-automated/commit/e767f9c890253abbb626be874b8296de9429311c))
* **fetchers,filters:** non-remote non-local posts titled as remote were slipping through; fixed (Ashby, Lever, Greenhouse) ([2ac364c](https://github.com/yepifantsev/job-search-automated/commit/2ac364ca02de7b749c8c12d467083d88bed1ca8f))

## [0.5.0](https://github.com/yepifantsev/job-search-automated/compare/v0.4.0...v0.5.0) (2026-12-22)

### Features

* **ui:** first changes to set up mobile view ([da2062d](https://github.com/yepifantsev/job-search-automated/commit/da2062da283250695a8c9f7abb84f292bd38f2b2))
* **ui:** more UI changes to optimise mobile view ([138ca0c](https://github.com/yepifantsev/job-search-automated/commit/138ca0c605504a21d11086f2e24c4321cfdb02ab))
* **web:** split App into modular views ([fdc75b1](https://github.com/yepifantsev/job-search-automated/commit/fdc75b19e2cd1a36ca8786aa6c8c80c3954e4073))

## [0.4.0](https://github.com/yepifantsev/job-search-automated/compare/v0.3.0...v0.4.0) (2026-12-21)

### Features

* **ui:** add standalone LaTeX templates editor tab with validation and revert ([35a2b75](https://github.com/yepifantsev/job-search-automated/commit/35a2b7514817eaae7dadeb0a52424390607cda51))
* **ui:** cleanup of special characters on company and position names, extra column in UI to track generated PDFs, abbreviating file names ([26d229a](https://github.com/yepifantsev/job-search-automated/commit/26d229a969343778cdeb8f49c0ebfb7acaec1e37))

### Bug Fixes

* add throttling to workway fetcher, caching to the pipiline, to address rejected requests ([7fd1e51](https://github.com/yepifantsev/job-search-automated/commit/7fd1e518d0dc34dc06af82f61aeeca060135a98d))
* adding visility into boards with 0 matches ([a43f592](https://github.com/yepifantsev/job-search-automated/commit/a43f592fe8128e79a564b718102113fa5fbd974a))
* addressing slow runs by not retryin 429s and skipping details for seen jobs ([7daa203](https://github.com/yepifantsev/job-search-automated/commit/7daa2031956f1d938161cd11103ae0ccb8bbabfd))
* adds 4.5s timeouts to stay below peak RPM ([cf0bcc6](https://github.com/yepifantsev/job-search-automated/commit/cf0bcc681bbe47423396b8a69213cdb32cd6f47e))
* correcting docs generated flag ([4e6c6be](https://github.com/yepifantsev/job-search-automated/commit/4e6c6be126d5e494d3d876b2d72a9c8e8430456c))
* fix to support comma separated list of filter items for HN ([ca66530](https://github.com/yepifantsev/job-search-automated/commit/ca665305f7e95a0acd7e01fdc694c96771d1320d))
* warm up session cache ([36c815d](https://github.com/yepifantsev/job-search-automated/commit/36c815d36865fa19f428bcdce2f7c41fe5576f3e))

### Code Refactoring

* settings components refqactor, udpate to personalize PDF names. ([5224b84](https://github.com/yepifantsev/job-search-automated/commit/5224b8457dffed8104ad10e55f2a4dec04e8bc53))

## [0.3.0](https://github.com/yepifantsev/job-search-automated/compare/v0.2.0...v0.3.0) (2026-12-21)

### Features

* add custom search text to Workday ([86d678d](https://github.com/yepifantsev/job-search-automated/commit/86d678d41616d989fd772374d1c770931ac715f6))
* **status:** add interactive status tracker CLI and storage unit tests ([3fd94b3](https://github.com/yepifantsev/job-search-automated/commit/3fd94b311f1946c29c61c3ad3393c387704ab084))
* **ui:** add authenticated Vue FE + GitHub Pages deploy workflow ([757fb38](https://github.com/yepifantsev/job-search-automated/commit/757fb38549d2582122a72f9122f98e7d4e66a137))
* **ui:** add Settings and Targets editor tab with Workday URL parser ([56cabee](https://github.com/yepifantsev/job-search-automated/commit/56cabee217d958086e5071e4f0f8c0bf8e267edf))

## [0.2.0](https://github.com/yepifantsev/job-search-automated/compare/v0.1.0...v0.2.0) (2026-12-20)

### Features

* added location filtering ([471fdc6](https://github.com/yepifantsev/job-search-automated/commit/471fdc6c15461f81460388e1610666daa4e62d2a))
* added Workday with its custom URL structure ([5f3bdd9](https://github.com/yepifantsev/job-search-automated/commit/5f3bdd96f9aab18ca1b50d220985530f9923322a))
* **cli:** add per-tenant seed script and unit tests; add tailor notes as a tenant setting ([c5d10a4](https://github.com/yepifantsev/job-search-automated/commit/c5d10a41a2bbec1135bc01d6df1b7d2f6d92d569))
* **storage:** add zero-dependency Supabase and local storage adapters ([e02cf01](https://github.com/yepifantsev/job-search-automated/commit/e02cf01561b1e7ce24f0d5a095183550bcf9576d))
* **storage:** wire Supabase Postgres storage and unit tests ([478d781](https://github.com/yepifantsev/job-search-automated/commit/478d7818752f5cd7874676179b4cfafc00e19b8c))

### Bug Fixes

* cleanup for some common phrases not applicable to job description ([6544b7e](https://github.com/yepifantsev/job-search-automated/commit/6544b7e39aad626911630ca8e25edb216c3dda0e))
* cleaup to generalize names ([1faafd2](https://github.com/yepifantsev/job-search-automated/commit/1faafd29f373f6ac2311e7add603511f9c3e4996))
* final names clean ([2b005f5](https://github.com/yepifantsev/job-search-automated/commit/2b005f57a53def173770963ea4cc497909fdeb81))

### Documentation

* updated MDs in prep for going public ([902230e](https://github.com/yepifantsev/job-search-automated/commit/902230e80680d28535558316c9f8f98865f74856))

### Build System

* adding npx release-it ([e170460](https://github.com/yepifantsev/job-search-automated/commit/e170460dfce6685e30ec9e620e739c86ca25eefd))
