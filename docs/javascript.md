# JavaScript API

Plugin JS `filters.js` je čistý vanilla ES2020, žádné závislosti, spouští se jako IIFE. S externím kódem komunikuje přes **DOM (data-* atributy)**, **DOM events** a poslední stav filtrů v `window.krizkyFilters.lastUpdate`.

## Custom event `krizky-filters:update`

Po každé změně filtru (a při inicializaci) plugin vysílá custom event na `document`:

```javascript
document.dispatchEvent(new CustomEvent("krizky-filters:update", {
  detail: {
    filtered: 61,               // počet záznamů po aplikaci filtrů
    total: 537,                 // celkový počet záznamů
    filteredRecords: [ ... ],   // aktuálně filtrované záznamy (reference, ne kopie), v pořadí po seřazení
    sort: "-cena",              // aktivní řazení záznamů ("cena", "-cena") nebo null (výchozí pořadí)
    activeState: {              // aktivní filtry po dimenzích
      typ: ["kriz"],
      stitky: ["baroko", "hrbitov"]
    },
    facets: {                   // null když facets: false; jinak počty per dimension
      typ: { kriz: 61, socha: 3, ... },
      stitky: { baroko: 42, hrbitov: 19, ... }
    }
  }
}));
```

**`filteredRecords`** obsahuje reference na skutečné záznamy z filter JSONu — ne kopie, ne serializované data. Záznamy jsou v pořadí po seřazení (viz `sort`; bez řazení v pořadí filter JSONu). Ostatní pluginy mohou pole procházet a použít libovolná pole záznamu (`slug`, `id_radku`, atd.).

**Když to zapadá:**

- Custom widget potřebuje aktualizovat vlastní UI (combobox trigger label, chip lišta)
- Externí JS chce reagovat na změnu filtru (analytics, animace)
- Vlastní kód potřebuje sledovat počet filtrovaných výsledků

**Příklad — reaktivní chip lišta v combobox designu:**

```javascript
document.addEventListener("krizky-filters:update", (e) => {
  const { activeState } = e.detail;
  const chipContainer = document.querySelector("[data-my-chips]");
  chipContainer.innerHTML = "";
  for (const [dim, slugs] of Object.entries(activeState)) {
    slugs.forEach(slug => {
      const chip = document.createElement("button");
      chip.textContent = `${dim}: ${slug}`;
      chip.dataset.filterClearDim = dim;  // klik zruší celou dimenzi
      chipContainer.appendChild(chip);
    });
  }
});
```

Event se vysílá **po** interním překreslení karet a stránkování — DOM je v tu chvíli konzistentní se `state`.

### Skript, který se spustí později

První událost přijde hned po načtení dat filtru. Skript, který se spustí až po ní, ji nezachytí. Stejný objekt jako v `e.detail` proto najde ve `window.krizkyFilters.lastUpdate`. Než filtry poprvé proběhnou, `window.krizkyFilters` neexistuje.

```javascript
document.addEventListener("krizky-filters:update", (e) => update(e.detail));
if (window.krizkyFilters?.lastUpdate) {
  update(window.krizkyFilters.lastUpdate);
}
```

## Integrace s jinými plugins (např. mapa)

`krizky-filters:update` je stabilní API pro cross-plugin komunikaci. Jakýkoliv další plugin (mapa, analytics, custom counter, export atd.) se může připojit bez přímé závislosti na krizky-filters.

**Příklad — mapový plugin aktualizuje pins podle filtrů:**

```javascript
// Mapový plugin má vlastní JSON s coordinaty
const mapPins = new Map();  // slug → { marker, coords }
allMapRecords.forEach(r => {
  mapPins.set(r.slug, { marker: createMarker(r.lat, r.lng), coords: [r.lat, r.lng] });
});

// Reagovat na změnu filtru
document.addEventListener("krizky-filters:update", (e) => {
  const visibleSlugs = new Set(e.detail.filteredRecords.map(r => r.slug));
  for (const [slug, pin] of mapPins) {
    if (visibleSlugs.has(slug)) {
      pin.marker.addTo(map);
    } else {
      pin.marker.remove();
    }
  }
});
```

**Design principy:**

- Ostatní pluginy si drží vlastní data (mapa má coords, filtr má filter data) — decoupling
- Klíčem pro matching je `slug` nebo `id_radku` (co je jednoznačné v obou datasetech)
- Event vysílá i při inicializaci — plugin nemusí ručně inicializovat, stačí přidat listener
- `filteredRecords` je JS array reference — žádná serializace, žádné kopírování

**Rozšiřovatelnost:**

Když by v budoucnu potřeboval další plugin komunikovat opačným směrem (map → filter, např. „klikni na region a filtruj podle něj"), lze zavést vlastní event (např. `krizky-map:region-click`), který filter plugin bude odchytávat. Filter plugin ale aktuálně `on-<event>` API neposkytuje — cesta by byla přidat i tento směr, pokud to bude potřeba.

## URL state

Plugin ukládá stav do URL — stejný formát jako server-side stránkování:

```
Základ:       /vsechna-mista.html
Stránka N:    /vsechna-mista-N.html   (stránka v adresáři: /mista/N/)
Filtry:       ?typ=kriz&stitky=baroko,hrbitov
Kombinace:    /vsechna-mista-2.html?typ=kriz&stitky=baroko
```

**Cesta** kóduje číslo stránky (path segment). **Query params** kódují filtry — jedna dimenze = jeden parameter, více hodnot = čárka.

Vlastnosti:
- Řazení záznamů (`sortRecords` v `#filter-config`) je jeden parametr pojmenovaný podle `sortRecords.param` (výchozí `sort`): `?cena=3000000-5000000&sort=-cena` (`sort=cena` vzestupně, `sort=-cena` sestupně). Hodnota mimo `sortRecords.options` se ignoruje, výchozí řazení parametr nemá. Odkazy stránkování řazení zachovají.
- Funguje browser back/forward (`popstate` listener)
- URL bookmarkovatelná — vstup s URL parametry rovnou aktivuje filtr
- Rozsah (`type: range`) je jeden parametr `?cena=3000000-5000000` (`3000000-` jen od, `-5000000` jen do), viz [Range dim](#range-dim-číselný-rozsah)
- Middle-click / open-in-new-tab funguje díky reálným `href` atributům na pill/pagination linkách
- Kompatibilní s no-JS (server má statické stránky `/vsechna-mista-N.html`, filtry v query se pak jen ignorují)

## Data-attribute hooks

Všechny hookovací atributy fungují přes **event delegation** nebo přes DOM query při rendu — dynamicky vložené elementy fungují stejně jako statické. Můžeš je přidat kamkoliv do stránky, ne jen do filter widgetu.

### Filter controls

| Atribut | Chování |
|---|---|
| `[data-filter-value="slug"][data-filter-dimension="dim"]` | Element funguje jako filter control. Click → toggle hodnoty ve state, aplikovat filtr. |
| `[data-filter-range="min\|max"][data-filter-dimension="dim"]` | Číselné pole mezí dimenze `type: range`, viz [Range dim](#range-dim-číselný-rozsah). |
| `[data-filter-sort]` | `<select>` řazení záznamů. Hodnoty `""` (výchozí pořadí), `field` (vzestupně), `-field` (sestupně). Změna vrátí stránkování na stranu 1. Řazení se aplikuje na vyfiltrované záznamy před stránkováním, `null`, chybějící hodnoty a prázdné řetězce jsou vždy na konci. `[data-filter-clear]` řazení neresetuje. Funguje jen s `sortRecords` v configu. |
| `[data-filter-clear]` | Click → vyprázdnit všechny filtry (včetně rozsahů). Element se skryje (`hidden`) když nic není aktivní. |
| `[data-filter-clear-dim="dim"]` | Click → vymazat jen tu dimenzi. Užitečné pro chip × tlačítko nebo per-dimension clear v combobox triggeru. |

### Zobrazení jen s JS

| Atribut | Chování |
|---|---|
| `[data-filter-js-only]` | Prvek je vidět jen dokud má `<html>` třídu `filter-js` (nastavuje ji inline skript v `<head>`, CSS ostatní skryje). `filters.js` třídu odebere, když filtrování neoživí, a stránka se pak chová staticky. |

`filters.js` odebere třídu `filter-js` ve třech případech:

- chybí `#filter-config` nebo jeho obsah nejde naparsovat,
- na stránce není mřížka (`gridSelector`),
- selže načtení nebo parsování JSON (včetně výjimky při inicializaci).

Ovládání je vidět hned při vykreslení, takže uživatel může psát do textového hledání ještě před načtením dat. Text z `[data-filter-text-dimension]` inputu, který tam v okamžiku načtení dat je, se po načtení použije: má přednost před hodnotou z URL, nastaví se do filtru a do URL (přes `history.replaceState`, takže nevznikne nový záznam v historii) a zobrazí se tlačítko pro vymazání. Prázdný input hodnotu z URL nepřebíjí.

**Známé omezení:** když se inline skript spustí, ale `filters.js` se vůbec nenačte (např. 404 po chybném nasazení), třídu `filter-js` nikdo neodebere a ovládání zůstane vidět bez funkce.

### Status výstupy

| Atribut | Chování |
|---|---|
| `[data-filter-count-filtered]` | JS zapisuje počet filtrovaných záznamů jako `textContent` |
| `[data-filter-count-total]` | JS zapisuje celkový počet |
| `[data-filter-count]` | Alternativa — původní textový obsah slouží jako template. JS nahradí `{filtered}` a `{total}`. |
| `[data-filter-active-list]` | JS renderuje `<button class="filter-chip">` per aktivní hodnotu. Klik na chip = odebrat hodnotu. |

**Příklad počítadla:**

```html
<p data-filter-count>Zobrazeno {filtered} z {total} míst</p>
```

Při inicializaci `data-filter-count-orig` uchová původní text, JS pak jen nahrazuje placeholdery.

### Grid & paginace

| Atribut | Chování |
|---|---|
| `[data-filter-grid]` | Kontejner karet — JS ho vyprázdní a naplní klonovanými `<template>` elementy |
| `[data-filter-pagination]` | Kontejner stránkování — JS ho naplní `<nav class="pagination">` HTML |
| `[data-static-pagination]` | Wrapper okolo server-rendered paginátoru — JS ho skryje, když převezme kontrolu |

### Card template

Cíl je `<template id="card-template">`, obsah renderovaný z partial souboru zadaného v `filters.card_template`. JS klonuje jeho `content` per záznam.

Podrobnosti: [card-template.md](card-template.md).

## Facets

Aktivují se v configu (`filters.facets: true`). Po každém updatu filtru:

1. Pro každou dimenzi X spočítá `subset` = záznamy odpovídající všem AKTIVNÍM filtrům KROMĚ filtru na X
2. Pro každou hodnotu V v X spočítá, kolikrát se V vyskytuje v `subset`
3. Aktualizuje DOM: každý `[data-facet-count]` element uvnitř `[data-filter-value]` dostane nový count
4. Podle `facetsMode` skryje/znepřístupní hodnoty s count = 0
5. Celé dimenze bez dostupných hodnot označí jako `is-disabled` (kromě dimenze s aktivní hodnotou — tam musí zůstat cesta ven)
6. **Přerovná DOM elementy** podle `sort` klíče dimenze — se stejnou logikou jako Python side (viz [configuration.md#sortování](configuration.md#sortování)). Při shift ze static counts na facet counts se hodnoty automaticky přeuspořádají (např. `sort: -count,alpha` posune nejčastější dostupnou hodnotu na začátek). Pořadí drží stejný sort spec jako build-time — konzistentní s tím, co vidí uživatel bez JS.

**Data hooks pro facety:**

| Atribut | Chování |
|---|---|
| `[data-facet-count]` uvnitř `[data-filter-value]` | JS zapisuje aktualizovaný count |
| `[data-combobox]` / `.fbar-dim` | JS přepíná `is-disabled` třídu podle dostupnosti |
| `[data-combobox-option]` (nebo `[data-filter-value]` samotný když není zabaleno) | JS přepíná `hidden` (mode: hide) nebo `is-disabled` (mode: disable) |

**Vlastní widget s facetami:**

Poslouchej `krizky-filters:update` event a čti `e.detail.facets[dim][slug]`. Můžeš úplně bypassovat plugin DOM update tím, že vlastní widget nepoužívá standardní hierarchie — plugin update je pak "best effort" a nic nerozbije.

```javascript
document.addEventListener("krizky-filters:update", (e) => {
  const facets = e.detail.facets;
  if (!facets) return;  // facets not enabled
  // Update your own UI here
  for (const [dim, counts] of Object.entries(facets)) {
    console.log(`Dim ${dim}:`, counts);
  }
});
```

## Text dim (fulltextové hledání)

`type: text` dimenze je speciální případ. Chování:

- **State**: `state.get(dim)` = `Set([queryString])` — jednoprvková množina drží dotaz jako string (pro konzistenci se zbytkem architektury)
- **URL**: `?q=xxx` bez comma-splittingu (query může obsahovat čárku, plugin ji nerozsekne)
- **Filter logika**: dotaz rozsekán na slova podle whitespace; **každé** slovo musí být obsaženo (jako substring) v **alespoň jednom** poli z `searchFields`. Slova se mohou nacházet v různých polích téhož záznamu.
- **Normalizace**: `String.normalize("NFKD")` + strip combining chars → diakritika-agnostic, case-insensitive
- **Debounce**: 200 ms (konstanta `TEXT_DEBOUNCE_MS`)
- **Neúčastní se**: facet compute, DOM reorder, `updateFilterStates`

**Data-atribut hooks pro text dim:**

| Atribut | Chování |
|---|---|
| `[data-filter-text-dimension="dim"]` | Input element — JS připne `input` listener s debouncem, čte `input.value` |

Sync z URL do inputu funguje automaticky (`syncTextInputs` volané z `filterAndRender`). Aktivní element (focused) se neaktualizuje, aby uživatelův typing nebyl přerušen.

**Vlastní text widget** může být cokoliv — `<input>`, `<textarea>`, dokonce více inputů s různými dimenzemi. Musí mít `data-filter-text-dimension` a číst jeho hodnotu přes property `.value`.

## `#filter-config` script tag

Plugin injektuje do stránky JSON s konfigurací filtru:

```html
<script type="application/json" id="filter-config">
{
  "jsonUrl": "/jsons/vsechna-mista-filter.json",
  "basePath": "/vsechna-mista.html",
  "photosBaseUrl": "https://cdn.example.com",
  "pageSize": 24,
  "gridSelector": "[data-filter-grid]",
  "window": 2,
  "boundary": 1,
  "dimensions": {
    "typ": {"label": "Typ", "type": "select"},
    "stitky": {"label": "Štítek", "type": "multiselect", "many": true},
    "cena": {"label": "Cena", "type": "range", "unit": "Kč", "step": 100000}
  },
  "sortRecords": {
    "param": "sort",
    "options": [
      {"field": "cena", "label": "Cena"},
      {"field": "plocha", "label": "Plocha"}
    ]
  }
}
</script>
```

`sortRecords` je `null` (nebo chybí), když stránka řazení nemá, a pak se nic nemění. Jinak `param` je název URL parametru a `options` seznam polí záznamu, podle kterých jde řadit.

Dimenze `type: range` má v configu navíc `unit` (text za čísly, v chipu aktivního filtru) a `step` (atribut `step` číselných polí).

## Range dim (číselný rozsah)

`type: range` je rozsah od–do nad číselným polem záznamu (klíč dimenze = název pole = název URL parametru).

- **State**: `Set([ "3000000-5000000" ])`, jeden kanonický řetězec jako u textové dimenze. Tvar `activeState` v `krizky-filters:update` se nemění.
- **URL**: `?cena=3000000-5000000`, jen dolní mez `?cena=3000000-`, jen horní mez `?cena=-5000000`. Čísla jsou nezáporná, desetinná s tečkou. Neplatná hodnota (`abc`, `1-2-3`, `-`, číslo s tolika číslicemi, že přeteče do `Infinity`) se ignoruje. Když je min > max, meze se prohodí. Kanonický tvar je vždy bez exponentu (`0.0000001-`, ne `1e-7-`), takže projde zpět parsováním.
- **Shoda**: meze jsou včetně. Záznam s hodnotou `null`, bez pole nebo nečíselnou při aktivním rozsahu neprojde. Číselný řetězec (`"52.5"`) se bere jako číslo.
- **Ovládání**: pole `[data-filter-range]` reagují na `change` hned a na `input` s debounce 300 ms (konstanta `RANGE_DEBOUNCE_MS`). Obě pole prázdná nebo neplatná = dimenze není aktivní. Změna vrací stránkování na stranu 1. Pole dimenze, kterou uživatel právě mění, se kanonickým stavem nepřepisují (prohozené meze se tak projeví jen ve stavu, URL a chipu, ne v rozepsaném poli).
- **Fasety (placeholdery)**: placeholdery polí `min` a `max` jsou minimum a maximum pole přes záznamy, které projdou všemi aktivními filtry kromě tohoto rozsahu (bez `facets` přes všechny záznamy). Bez takového záznamu jsou prázdné. Přepočítají se při každém `filterAndRender`. `computeFacets` range přeskakuje, ale rozsah zužuje fasety ostatních dimenzí.
- **Chip**: „Cena: 3 000 000–5 000 000 Kč“, „Cena: od 3 000 000 Kč“, „Cena: do 5 000 000 Kč“. Klik na chip rozsah odebere, `[data-filter-clear]` ho vyprázdní také.

| Atribut | Chování |
|---|---|
| `[data-filter-range="min\|max"][data-filter-dimension="dim"]` | Číselné pole dolní (`min`) nebo horní (`max`) meze. Pole se vyplňují ze stavu při načtení, back/forward, odebrání chipu a vyčištění (fokusované a právě měněná dimenze se nepřepisují). |

### `globalThis.krizkyFiltersPure`

`filters.js` vystavuje čisté funkce (`toNumber`, `plainNumber`, `parseRangeValue`, `serializeRange`, `matchesRange`, `rangeExtent`) jako `globalThis.krizkyFiltersPure`, aby šly testovat přes `node --test` bez DOM (`tests/js/load-filters.mjs`). Je to jen pro testy, ne stabilní API.

Custom JS to může přečíst pro vlastní účely (např. combobox JS potřebuje znát seznam dimenzí a jejich labely). Nikdy se do konfigurace nezapisuje z JS — je to input pro plugin.

## Vlastní widget — pattern

Když chceš vlastní filter widget (combobox, slider, atd.), postup je:

**1. Přebij `_filter_widget.html`** — vlastní HTML struktura obsahující elementy s `data-filter-value` a `data-filter-dimension`.

**2. Napiš vlastní JS** pro UI interakce (open/close dropdown, search filtering, apod.).

**3. Poslouchej `krizky-filters:update`** — aktualizuj UI na základě `e.detail.activeState`.

**Klíčová pravidla:**

- Nikdy nemanipuluj přímo se `state` pluginu — použij click na `[data-filter-value]` (přidat) nebo `[data-filter-clear-dim]` (odebrat).
- Neinjektuj filtry přímo do URL — plugin to řeší sám.
- Neblokuj event propagaci na filter control elementech — plugin je odchytává na document úrovni.

## Debugging

Kontroly v browser konzoli:

```javascript
// Config injektovaný do stránky
JSON.parse(document.getElementById("filter-config").textContent);

// Aktuální URL params
new URLSearchParams(location.search);

// Poslední update event (uložíš si sám)
document.addEventListener("krizky-filters:update", (e) => {
  window.lastUpdate = e.detail;
  console.log("filter update:", e.detail);
});

// Skutečné data v filter JSONu
fetch(JSON.parse(document.getElementById("filter-config").textContent).jsonUrl)
  .then(r => r.json())
  .then(data => window.filterData = data);
```
