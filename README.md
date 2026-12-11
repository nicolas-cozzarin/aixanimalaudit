# AIxAnimal Audit

The website for an audit of how AI labs that signed the EU General-Purpose AI Code of Practice treat non-human welfare in their public documents.

Address: https://nicolas-cozzarin.github.io/aixanimalaudit/

For now the site shows made-up example data about fictional labs ("Example Lab 1" to "Example Lab 8"), to show how the results will look. The audit itself, with its method, rubric, keywords, decisions, code and data, is in https://github.com/nicolas-cozzarin/aixaaudit.

The site is plain HTML, CSS and one JavaScript file. There is no build step. The page reads three CSV files from `data/` and builds the summary and the scorecard from them.

## Run it locally

In this folder:

```
python -m http.server
```

Then open http://localhost:8000. Opening `index.html` directly will not load the CSV files.

## Swap in the real results

1. Copy `data/scores.csv` and `data/documents.csv` from https://github.com/nicolas-cozzarin/aixaaudit into `data/`, unchanged.
2. Replace `data/labs.csv` with the real labs: the lab ids used in the audit's `documents.csv`, the names to show, signatory `yes` or `no`, and the order. Signatories come first, then the comparison lab.
3. In `index.html`, set `data-prototype="false"` on the `<body>` tag and delete the `noindex` line.

Pilot documents, and documents whose note starts with "Not used" or "Not scored", are ignored automatically, together with their scores. A document with no url counts as searched for and not found. Rows the page cannot use are skipped and listed as warnings in the browser console.

## Files

- `index.html`: the page and its fixed text.
- `rubric.html`: a short version of the rubric. The full rubric is in the audit repository.
- `scorecard.js`: reads the CSV files and builds the summary, the scorecard and the details.
- `style.css`: all styles.
- `data/labs.csv`: `lab,name,signatory,order`
- `data/documents.csv`: the same columns as the audit's file.
- `data/scores.csv`: the same columns as the audit's file.
- `.nojekyll`: tells GitHub Pages to serve the files as they are.

## Custom domain

If a custom domain is added later, add a `CNAME` file with the domain and set up DNS as GitHub's Pages documentation explains.
