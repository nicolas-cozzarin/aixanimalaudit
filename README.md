# Non-humans in AI safety documents

A review of what eight AI companies publish about animals and model welfare, with the exact quotes and links to the sources.

Address: https://nicolas-cozzarin.github.io/nonhumans-in-ai-safety-documents/

The method, rubric, keywords, decisions, code and data are in the source repository: https://github.com/nicolas-cozzarin/aixaaudit.

The site is plain HTML, CSS and one JavaScript file. There is no build step. The page reads four CSV files from `data/` and builds the summary and the tables from them. Each lab gets two levels per risk, one for its risk documents and one for its behaviour rules. The groups are set at the top of `scorecard.js` and match the ones in the source repository.

## Run it locally

In this folder:

```
python -m http.server
```

Then open http://localhost:8000. Opening `index.html` directly will not load the CSV files.

## Update the data

1. Copy `data/scores.csv`, `data/documents.csv` and `data/extra_quotes.csv` from https://github.com/nicolas-cozzarin/aixaaudit into `data/`, unchanged.
2. If the labs change, edit `data/labs.csv`: the lab ids used in `documents.csv`, the names to show, signatory `yes` or `no`, and the order.

Pilot documents, and documents whose note starts with "Not used" or "Not scored", are ignored automatically, together with their scores. A document with no url counts as searched for and not found. Rows the page cannot use are skipped and listed as warnings in the browser console.

## Files

- `index.html`: the page and its fixed text.
- `rubric.html`: a short version of the rubric. The full rubric is in the source repository.
- `scorecard.js`: reads the CSV files and builds the summary, the tables and the details.
- `style.css`: all styles.
- `data/labs.csv`: `lab,name,signatory,order`
- `data/documents.csv`: the same columns as the file in the source repository.
- `data/scores.csv`: the same columns as the file in the source repository.
- `data/extra_quotes.csv`: more quotes for the boxes, with the same columns as the file in the source repository: `doc_id,risk,quote,page,note`. They never change a level.
- `.nojekyll`: tells GitHub Pages to serve the files as they are.

## Custom domain

If a custom domain is added later, add a `CNAME` file with the domain and set up DNS as GitHub's Pages documentation explains.
