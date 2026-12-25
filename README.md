# Scholar Journal Highlighter

A Chrome extension for business school students and researchers. Highlights top-tier journals on Google Scholar so you can quickly spot quality publications when searching for papers, checking citations, or browsing author profiles.

Focuses on UTD24, FT50, and ABDC (A\*/A only) -- the journal lists that matter for business research.

## 📌 A Note on This Project

I built this for myself as a business school researcher, and it already does everything I need day-to-day -- journal highlighting, library proxy access, citation badges, custom lists, and more. I'm happy to share it with fellow scholars! 🎓

That said, this is primarily a personal tool, so updates may be infrequent. If you have a feature idea that could benefit business researchers as a whole, please open an [issue](../../issues) -- I do keep an eye on them! Just know that this is geared toward business/management researchers who live and breathe UTD24 and FT50, so it may not cover every discipline.

## Important: About Sci-Hub

This extension includes an optional Sci-Hub integration for convenience. **Sci-Hub is not endorsed or recommended for bypassing publisher paywalls.** Accessing copyrighted articles without authorization may violate copyright law in your jurisdiction. We strongly encourage you to use your university's library proxy to access papers through legitimate institutional subscriptions. The Sci-Hub feature is **disabled by default** and provided only for users who understand and accept the associated risks.

## Features

### Journal Highlighting

- Matching journals appear with colored borders, background tints, and tier badges
- Independent toggle for each journal list
- Non-matching results: show all, dim, or hide
- Custom journal list (My List) with add/remove, import (.xlsx/.csv), export (.csv), and clear all
- Alias matching for abbreviated journal names (e.g., "JMR" for Journal of Marketing Research)
- Auto-updates journal data from GitHub (24-hour cache, manual Refresh button in settings)
- Works on both search results and author profile pages
- Works with Google Scholar's infinite scroll

### Paper Access (v3.0+)

- **Library proxy** (recommended): adds a Library button that opens the paper through your institution's proxy (e.g., EZproxy, OpenAthens). Enter your proxy URL in settings -- works with any university.
- **EBSCO links** (v3.4+, optional): adds an EBSCO button, and an optional second "Sources" button (v3.4.5+; named "Find" in v3.4.5), that open the paper through EBSCO's or your library's link resolver, using the paper's DOI. Works only if your library uses EBSCO and your browser is logged in (campus network or school login); what you get depends on your library's subscriptions.
- **Sci-Hub links** (optional): adds a Sci-Hub button next to each search result title. Uses DOI extraction from Google Scholar citation pages, with CrossRef API as fallback. Sci-Hub URL is user-configurable. See [disclaimer](#important-about-sci-hub).
- **Citation highlighting**: high-citation papers are visually emphasized (100+, 500+, 1000+).
- **Profile summary bar** (v3.2+): on author profile pages, shows publication counts per list with percentages across all publications (e.g., "76 UTD24 (10%) | 105 FT50 (14%) | 777 in Scholar profile").

## Supported Journal Lists

| List | Journals | Color | Source |
|---|---|---|---|
| UTD24 | 24 | Purple | UT Dallas top 24 business journals |
| FT50 | 50 | Teal | Financial Times top 50 journals |
| ABDC (A\*/A) | 849 | Amber | Australian Business Deans Council (A\* and A only) |
| My List | User-defined | Gray | Custom journals added via popup |

**My List notes:** Journal names must match exactly how they appear on Google Scholar -- no typos, no extra spaces. Matching is exact (ignoring case and punctuation), so copy the name as Scholar shows it. You can import a list from `.xlsx` or `.csv` (column A, one journal per row, first row is skipped as header). A [sample CSV](docs/sample-import.csv) is included in this repo.

## Install

### Step 1: Download

Download the latest release zip from [Releases](../../releases) and unzip it to a folder on your computer.

### Step 2: Enable Developer Mode and Load

Go to `chrome://extensions/` in your browser. Turn on **Developer mode** (top-right corner, marked **1** below), then click **Load unpacked** (top-left, marked **2**) and select the unzipped extension folder.

![Enable Developer mode and Load unpacked](docs/images/install-developer-mode.jpeg)

### Step 3: Pin the Extension and Configure Settings

Click the puzzle icon in Chrome, then pin Scholar Journal Highlighter. Click the extension icon to open settings.

<table><tr>
<td><img src="docs/images/install-pin-extension.jpg" width="280" alt="Pin extension to toolbar"></td>
<td width="40"></td>
<td><img src="docs/images/popup-settings.jpg" width="280" alt="Extension settings popup"></td>
</tr></table>

**Library proxy (recommended):** Enable "Library proxy" and enter your institution's proxy URL prefix. Examples:
- EZproxy: `https://ezproxy.yourschool.edu/login?url=`
- OpenAthens: `https://go.openathens.net/redirector/yourschool.edu?url=`

The extension formats the paper link correctly for each type. With OpenAthens, the paper opens on the publisher's normal address (no proxy name in the URL); look for "Access provided by [your school]" on the page.

**EBSCO links (optional):** Enable "EBSCO links" and enter a link pattern with `{doi}` where the DOI goes. There are two fields: the first makes the **EBSCO** button, the second (optional, v3.4.5+) makes a **Sources** button beside it. Two kinds of link work, and you can put one in each field:
- EBSCO's general resolver: `https://openurl.ebsco.com/fulltext/doi:{doi}?sid=ebsco:plink:crawler&id=ebsco:doi:{doi}&crl=f`. It opens the PDF directly when it works. In a test on 102 papers from the UTD24 / FT50 journals (one library, December 2026) it did so for 67; the others ended on a record without full text, "No exact match" or "Persistent Link Login ... Error Code 108".
- Your library's own resolver (Full Text Finder): `https://resolver.ebscohost.com/openurl?custid=YOUR_LIBRARY_ID&groupid=main&authtype=ip,sso&id=doi:{doi}`. It opens a short page that lists every place your library has the paper (EBSCOhost, the publisher, JSTOR, ...), so it costs one more click but found a full-text source for 48 of the 50 papers it was tried on. `YOUR_LIBRARY_ID` is your library's EBSCO customer ID: open any "Find full text" / library link of your library (for example from Google Scholar's library links) and copy the value after `custid=` in the address.

A good setup: the general resolver as **EBSCO** (fast when it works) and your library's resolver as **Sources** (the backup).

SSRN working papers and other items your library does not have show no full-text source. When a paper's link has no DOI and CrossRef has no matching record, the buttons read "EBSCO: no DOI" / "Sources: no DOI".

**Sci-Hub (optional):** Enable "Sci-Hub links" if you wish to use it. See the [disclaimer above](#important-about-sci-hub).

## What It Looks Like

### Search Results

Journal badges (UTD24, FT50), Library/Sci-Hub buttons, and citation highlighting on Google Scholar search results.

![Google Scholar search results with highlighting](docs/images/search-results.jpg)

### Author Profile

Publication summary bar with counts and percentages, journal badges, access buttons, and citation highlighting. Click any count to filter.

![Author profile with summary bar and journal badges](docs/images/profile-page.jpg)

## Accessibility

Colors are designed to be distinguishable for users with color vision deficiency (1 in 12 men, 1 in 200 women in the US). All color-coded elements also carry text labels -- color is never the sole indicator.

- **Journal badges**: purple (UTD24), teal (FT50), amber (ABDC), gray (My List) -- avoids red-green and blue-purple confusion
- **Citation highlights**: luminance-based gray scale (light to dark) -- works for all colorblind types
- **All text meets WCAG AA contrast ratio** (4.5:1 minimum)

References:
- [Color Blindness - UNC School of Medicine](https://www.med.unc.edu/webguide/accessibility/color/)
- [Colour Blindness Awareness](https://www.colourblindawareness.org/colour-blindness/)
- [Types of Color Vision Deficiency - NEI](https://www.nei.nih.gov/eye-health-information/eye-conditions-and-diseases/color-blindness/types-color-vision-deficiency)
- [Color Blindness - Cleveland Clinic](https://my.clevelandclinic.org/health/diseases/11604-color-blindness)

## DOI Lookup

The Sci-Hub and EBSCO buttons need the paper's DOI. The extension finds it in this order:
1. **The paper's link** -- on search pages the title link, on profile pages the publisher link on the Google Scholar citation page. Most publisher links contain the DOI.
2. **CrossRef** -- if the link has no DOI, the [CrossRef API](https://api.crossref.org/) is asked with the title, first author, journal and year that Google Scholar shows. A DOI is used only when the record's title matches the paper; deleted DOIs are skipped. If nothing matches, the button says "no DOI" instead of opening another paper. No API key required. CrossRef allows one search per second, so on a page with many such papers the EBSCO buttons become active one after another.

## Development

### Project Structure

```
extension/          Chrome extension source
  manifest.json     Extension manifest (v3)
  content.js        Injects highlighting + access buttons into Google Scholar
  background.js     Service worker for data fetching, DOI lookup (CrossRef), config
  popup.html/js/css  Settings popup UI
  journals.json     Bundled journal data (fallback)
  styles.css        Highlighting and button styles

data/               Journal source data and config
  utd24.json        UTD24 journal names
  ft50.json         FT50 journal names
  abdc.json         ABDC A*/A journals with ratings
  custom.json       Seed custom list (empty)
  journals.json     Merged build output
  config.json       Default Sci-Hub URL and proxy URL

scripts/            Build tools
  extract_abdc.py   Extract A*/A from ABDC xlsx
  build_journals.py Merge all lists into journals.json

docs/images/        Screenshots for README
```

### Updating Journal Data

**UTD24 or FT50** (rarely changes):
Edit `data/utd24.json` or `data/ft50.json` directly, then run the build.

**ABDC** (every 1-2 years):
1. Download the ABDC Journal Quality List xlsx from [abdc.edu.au](https://abdc.edu.au)
2. Rename to `ABDC-JQL-2025.xlsx` and place in `data/`
3. Run: `python scripts/extract_abdc.py`
4. Run: `python scripts/build_journals.py`

**Build merged data:**
```bash
python scripts/build_journals.py
```
This outputs to both `data/journals.json` and `extension/journals.json`.

**Auto-update for installed extensions:** The extension fetches journal data and config from this repo on GitHub (24-hour cache). When you push updated data, all installed extensions pick up changes within 24 hours -- no reinstall needed.

**Updating Sci-Hub URL:** Edit `data/config.json` and push. Users can also override the URL in the extension popup settings.

### Releasing

1. Update version in `extension/manifest.json`
2. Commit and push
3. Create a GitHub Release tagged `vX.Y.Z` with a zip of the `extension/` folder
