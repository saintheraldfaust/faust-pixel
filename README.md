# Faust Pixel

Faust Pixel is a local editorial workspace for discovering, researching, and developing video ideas from premise to publication.

Discover starts with an empty brief, observation, interest, or constraint. Projects starts with an existing idea or draft. Commissioning a candidate links the resulting project to the original discovery records, including its evidence, experiments, feedback, and AI run history.

## Run locally

Install Node.js 24 or later, then run:

```sh
npm ci
npm start
```

Open [the local workspace](http://127.0.0.1:3000). The server binds to loopback. It stores projects, revisions, source references and run history in SQLite under `data/`. Set `FAUST_PIXEL_DATA` to use another directory.

Copy `.env.example` to `.env` to configure providers. Set `OPENAI_MODEL` and `OPENAI_API_KEY` for OpenAI, or use `OPENAI_BASE_URL` for a Chat Completions-compatible endpoint with JSON response mode. Set `FAUST_PIXEL_CONTEXT_TOKENS` to your model's context size and `FAUST_PIXEL_STREAM=true` if your provider supports streamed JSON completions. The app gathers and validates the entire response before saving proposals. Search works separately through Crossref or through YouTube when `YOUTUBE_API_KEY` is set. Both return metadata leads for review. [OpenAI API reference](https://developers.openai.com/api/reference/resources/chat), [Crossref REST API](https://www.crossref.org/documentation/retrieve-metadata/rest-api/), [YouTube search API](https://developers.google.com/youtube/v3/docs/search/list).

Manual capture, writing, revision recovery, project development and export are available without a model. An AI action sends the selected workspace records, methodology and approved creative memory to the configured provider. Exclude individual records or disable AI context for a project from its settings. Search requests send the text you enter to the selected research provider.

## Editorial knowledge

Faust Pixel registers the original `an idiot explains worksheet.md` as `pillar.an-idiot-explains`. Put the supplied file in the application folder or set `FAUST_PIXEL_WORKSHEET` to its path. The app also recognizes the capitalized filename in Herald's workspace. On first import it checks the 40 numbered sections and initial activation directive, records the source path, and stores the exact UTF-8 contents and SHA-256 digest. Knowledge shows the active hash, section index, operation routing and revision history. Approving an edit creates a new version. Activating an earlier revision restores it for future runs.

Set `FAUST_PIXEL_PROTOCOL` to use a local copy of the v1.1 supplementary protocol. The compiler extracts its creative runtime sections 2, 3, 4, 6 and 7. It also loads the creator profile, shared editorial practice and applicable pillar methodologies. The public repository includes the four separately authored pillar methodologies and shared runtime guidance. The creator's worksheet, specifications, workspace data and credentials are local inputs.

The compiler in [src/methodology.js](src/methodology.js) uses the worksheet's actual sections. Discovery and screening use observation-first methods, curiosity structures and editorial evaluation. Research and experiments use the source, claim and experimental procedures. Comedy, narrative, production and packaging apply their own routes. Deep discovery and research send the full worksheet. Secondary pillars use operation-specific sections. For an open session with several pillars, each pillar receives a separate model request. AI run history records document hashes, section IDs and record IDs.

Approve durable creative preferences in Knowledge to make them eligible for future requests. Project-specific feedback stays with its project or candidate. AI proposals require review before acceptance and accepted script suggestions create separate records that the creator can incorporate into the draft.

## Scope of the initial release

The app includes saved discovery sessions, searchable candidates, comparison, branching and merging, commission-to-project, adjustable question prompts, evidence and claim records, experiments, creative suggestions, script autosave and revision recovery, reading and printing, production and publication records, Markdown and CSV exports, and validated JSON backups. A backup includes all revisions and may contain unpublished work. Restore it into an empty workspace.

The production, reference, packaging and analytics areas currently use editable records and contextual AI actions. Dedicated storyboard and timeline editors, local media uploads, automatic analytics ingestion, and automatic full-text research and competition verification are pending. The app supports one local user. GitHub repository visibility does not expose an installed application's data.

## Verify

```sh
npm test
```

The functional tests run the application over HTTP and capture requests at a local mock model provider. A checkout with the supplied capitalized worksheet tests the original document text. A public checkout without it tests the same routing and persistence code using a marked test fixture.
