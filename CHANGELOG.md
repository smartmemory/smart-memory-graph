# Changelog

## Unreleased - Links away from the pointer fade (BUG-GRAPH-HOVER-LINKS-DO-NOT-FADE-1, 2026-12-25)

- fix: with the pointer on a node, links away from it fade like the nodes they join. Their rule stood before the base rule of all links, which set the opacity back. A selected link and a link on a found path stay as they are.

## Unreleased - A clicked node shows that it is selected (BUG-GRAPH-DETAILS-COVER-SELECTED-NODE-1, 2026-12-25)

- fix: the hover ends when the pointer leaves the canvas, also when "Node Details" slide in under it: the node wears the colour of the selection and nothing stays faded. A pointer over the details no longer hovers the nodes that lie under them.
- fix: in a narrow pane (the details take more than half of the canvas) the view moves so that the selected node lies beside the details: on a click, on a search hit and when the pane changes size. Zoom stays, a wide pane is unchanged.

## Unreleased - Words on the links are readable (BUG-GRAPH-DARK-LINK-WORDS-FAINT-1, 2026-12-25)

- fix: the words on the links of the graph (for example WROTE_ABOUT) have at least 4.5:1 on the canvas in Dark, at rest, selected, under the pointer and on a path. They were 1.6:1 at rest, because the graph draws them at the opacity of the link (0.6). In Light they were 2.8:1 at rest and are 4.5:1 or more now. Lines, widths, opacities, the colour of a selection and the words are unchanged, and a host that gives its own link colour (`theme.palette.edge`) keeps it.
- test: `tests/linkWordContrast.test.js` measures the colour that is seen, from the style a real Cytoscape resolves.

## Unreleased - Replay reaches the end of the run (BUG-GRAPH-REPLAY-END-NOT-REACHED-1, 2026-12-25)

- fix: the slider of the replay bar goes to the last event of the run, whatever its length, so the last part is drawn. Before, it moved in fixed steps of 0.05 s and stopped at the last step before the end (4.60 of 4.63 s).
- fix: Play stops on the last event and shows Play again. Before, the clock ran on past the end. Pressing Play there starts from the beginning. A run that is still sending goes on by itself, and a run being followed keeps following.
- fix: after such a stop, moving the slider keeps the replay paused there. Before, the next event that arrived started it again (BUG-GRAPH-REPLAY-END-NOT-REACHED-1-PLFIX-1).
- the arrow keys still move 0.05 s. Screen readers hear the position as a time.

## Unreleased - Small texts are readable in Dark (BUG-GRAPH-DARK-SMALL-TEXT-FAINT-1, 2026-12-25)

- fix: in Dark every text of the graph panels has at least 4.5:1 on the background it stands on, and every icon 3:1, also under the pointer: counts, "All | None", type words, hints, legends, menus, timestamps, ids and empty states. Light, layout and words are unchanged.
- fix: a type or status word drawn in the colour of its data is lightened in Dark just enough to read on its own tint (`textOnDark` in `core/graphColors.js`). Dots, borders and the canvas keep the colour itself.
- fix: the pressed "Path" and "Link" buttons and the hovered delete confirm are one shade deeper in Dark, so their white words read.
- fix: Ask panel, run log and replay bar: the same on a host without the design tokens. A citation in the Ask panel takes the accent made for text in Dark. In the Effects list the small words of a replaced row stay readable.
- test: `tests/darkContrast.test.js` reads the JSX of every component and measures each text and icon it finds.
## Unreleased - Effects: a confirmed link keeps its group confirmed (BUG-GRAPH-FOLD-CONFIRMED-FIRST-1, 2026-12-25)

- fix: a hidden decision that confirmed links reach, up or down, is counted and grouped as confirmed. Before, a suggested link on another side could take it first, so the confirmed prerequisite was missing from the collapsed view or shown as only suggested.

## Unreleased - Effects: plain words, and headings clear of the buttons (BUG-WEB-EFFECTS-VIEW-UNREADABLE-AT-SIZE-1, 2026-12-24)

- fix: no rule tags on screen. A card to review says "Would need review" instead of "R1 · would need review", the review lists give the rule's own name, and a ripple line says "<rule> triggers review of <rule>" on hover and in the list view.
- fix: the marker for what was left out reads "1 more, six steps away" instead of "+1 more at hop 6".
- fix: an internal id is never shown in place of a missing name, also in the screen reader name of a suggested link.
- fix: the zoom buttons and the upper "more" buttons have a row of their own, so they no longer cover the column headings.

## Unreleased - Effects is readable with many decisions (BUG-WEB-EFFECTS-VIEW-UNREADABLE-AT-SIZE-1, 2026-12-24)

- fix: the Effects graph opens at a readable size (card text 12 px or more) instead of shrinking everything to fit. "Fit" still shows everything, "Start view" goes back, and a hint such as "20 more to the right" says where the rest is.
- feat: one decision opens on itself, the rules it touches and its first step. Everything farther stands in group cards that give a count and the first names. A click opens a group in place without moving the chosen decision, a second click folds it again. "Open all groups" opens everything.
- fix: a new column layout (`layeredLayout.js`, `layeredColumns.js`, `layeredRoutes.js`) replaces dagre in this view. Lines run in lanes between the cards, so none crosses a card that is not one of its ends. A change always travels from left to right.
- style: cards are as high as their words with a border that can be seen, the chosen decision stands out, and lines carry words only when the link is not the usual "depends on". Hover or focus shows a cut text in full and brings that card's own lines forward.
- fix: every card and group can be reached with Tab in reading order and opened with Enter. A map with no decision in force draws empty.
- fix: a draft looked at on an earlier date no longer breaks Graph and List when only decisions farther out are that old. The nearest of them open the view, the rest is grouped beside a card that is drawn, and "+N more at hop N" hangs on a drawn card too.
- fix: a map with many dependencies lays out quickly (500 cards with two parents each: well under a second, before it did not finish). The order of the lines in a lane is found with the same result but without weighing every pair again for every place.
- fix: a closed group says what is only suggested: "13 more may depend on it" with "10 confirmed, 3 suggested" or "suggested, not confirmed" under it, also in the button's accessible name and in the heading over the groups. Workspaces that treat suggestions as real see no difference.
- test: `tests/decisionEffectsSize.browser.mjs` measures the rendered cards, lines and labels at 40 and 80 decisions.
- test: `tests/effectsFixRound1.test.js` covers those three, and the 80-decision fixture now has 80 cards, timed until the measured drawing is painted.
- test: `tests/rippleControl.browser.mjs` answers the note read a selection makes since BUG-PROGRESS-STREAM-NOTE-TEXT-AFTER-DELETE-1, and an unexpected request fails the test instead of ending the file with an error outside it.

## Unreleased - Effects: no "Replace the old rule" that can only fail (BUG-WEB-EFFECTS-REPLACE-BUTTON-CAN-ONLY-FAIL-1, 2026-12-23)

- feat: `DecisionEffects` takes an optional `replaceBlock(effects, choices, conflictId)` prop returning `{ text, takeBack }` or null. When it returns an object the conflict card shows `text` in place of "Replace the old rule", with "Take back that choice" when `takeBack` names other clashes. Without the prop nothing changes.

## Unreleased - Streamed notes read their text on selection (BUG-PROGRESS-STREAM-NOTE-TEXT-AFTER-DELETE-1 r2, 2026-12-20)

- fix: progress events carry a note's id, type and length only (service r1), so a note that reached the graph through the live stream had an empty detail panel. Selecting such a memory node now reads it once through the host adapter's scoped `getMemory(id)` (`src/core/noteHydration.js`); a note that was deleted (404 or no item) shows "This note was deleted." and never its old text; any other read failure logs one console warning naming the id and leaves the node as it was. A late answer for a node that is no longer selected is dropped.

## Unreleased - Effects: Graph or List, small maps by dependency, named draft changes (WEB-REFINE-EFFECTS-1, 2026-12-18)

- feat: `DecisionEffects` adds a Graph / List toggle for both scopes (`display`, `onDisplay` props; controlled when the host passes `display`). With no host choice it opens on List at 650 px wide or less and Graph above. Both views are drawn from the same nodes and links at the chosen date, so a switch never refetches and keeps the selection, zoom, draft, review marks and date.
- fix (r2): on phones (650 px wide or less) the side column no longer scrolls inside a 42dvh box, so the whole legend shows above the Graph / List toolbar in both views.
- feat: new `EffectsList` (`listRows`): each decision with its "Depends on" decisions and "N decisions depend on this", every name a button that opens it.
- feat: maps of 6 decisions or fewer (`SMALL_MAP`) use a left-to-right dependency layout (`dependencyLayout`) with each arrow drawn on its own path, and each card names its area (`cardKind`). Larger maps keep the grouped areas.
- feat: the draft's "What would change" keeps its summary line and now names what the draft would replace and what would need review, with the hop and what it depends on, each name a link to that decision (`CommitBar` `labels`, `onSelect`). It never says an item is unaffected.
- fix (r3): the List rows show the same marks as the Graph cards: the "◷ stale" mark on a stale stored review and the conflict-partner highlight (`data-conflict`). The other marks (draft, retiring, replaced, review hop, tags) were already shared; the step number is path-only and has no List counterpart.
- style: at 650 px or less the List view and the page grow with their content instead of a fixed height.

## Unreleased - Toolbar wraps instead of clipping (BUG-GRAPH-TOOLBAR-CLIP-1, 2026-12-17)

- fix: the graph toolbar is a wrapping row with a minimum height (`min-h-[3rem]`, `flex-wrap`) instead of a fixed `h-12` single row, so the last controls ("Conflicts", "Link") are no longer cut mid-word at 1340 px. One row and the same height at 1600 px.

## Unreleased - PLAT-NODE24-SWITCH-1 (2026-12-16)

- Tooling: JavaScript toolchain moves from Node 22 to Node 24 (`.nvmrc`, CI `setup-node`, `engines.node` where it named 22). Tests, builds and lint run clean on 24 in the trial (PLAT-NODE24-TRIAL-1).

## Unreleased - A partial conflict check cut by the search's scan budget is explained (BUG-DECISION-CONFLICT-CHECK-PARTIAL-REFUSES-SAVE-1, 2026-12-15)

- contract: `contracts/decision-effects.json` `ConflictCheck`: a `partial` check may carry `omitted` 0 only with `omitted_at_least` true (core reports a read cut by the scan budget that way: every rule it reached was checked, how many more exist is unknown).
- fix: `EffectControls` says "Partial check: checked the N closest related rules, the search could not read past them, so more related rules may be unchecked." for that shape, where it said "Could not finish checking ... Try again.". Save follows `save_allowed` as for every partial check.

## Unreleased - Decision details (2026-12-13)

- Keyboard users can focus and scroll the full decision text when it differs from the graph label.
## Unreleased - Decision dates (ASTRA-FIX-DEMO-15-2026-12-13)

- Show years on decision cards and replacement dates when the timeline crosses a calendar year.

## Unreleased - Contract: supersede takes tags and domain, and a decision's links can be read (BUG-DEC-SUPERSEDE-API-1, 2026-12-11)

- contract: `contracts/decisions.json` notes the supersede body's `domain` and `tags` and the answer's create-shaped fields (`decision_id`, the replacement's fields, `new_decision`); new route `get_depends_on` (`GET /memory/decisions/{id}/depends-on`). `contracts/decision-effects.json` adds `DependsOnLink` and `DependsOnLinks`. Additive; no package code changes.

## Unreleased - The graph says when a read failed (BACKLOG-SCREENS-GRAPH-SILENT-FAIL-1, 2026-12-10)

- fix (user-visible): when the full-graph read fails and the viewer draws the list fallback (or the bulk edge read fails), the canvas shows "Some links could not be loaded." with Retry. A Retry (or Refresh) that fails over a shown graph says "The graph could not be refreshed." and keeps the graph. `useGraphData` returns `degraded` (string or null); a whole read clears it. Background ticks stay quiet.
- fix (user-visible): in the hop stepper one failed neighbour fetch no longer ends in "nothing further". Each frontier id counts as fetched only after its own fetch succeeds (`Promise.allSettled`); successful rows are kept, the failed ids stay in the frontier, and the stepper says "some neighbours could not be loaded" with a Retry (`retryMore`, user-driven). Next hop stays available for the rows that did load.
- test: `src/hooks/graphSilentFail.test.js` (new).

## Unreleased - Effects screen takes the host's controls (BUG-WEB-EFFECTS-VIEW-DESIGN-LANGUAGE-1, 2026-12-09)

- fix (round 2): the Effects screen follows the host's type, spacing and layout, not only its controls. `effects.css` reads the host's tokens (`--sm-card-pad`, `--sm-stack-gap`, `--radius`, inherited font) for card radius and shadow, panel padding, heading and text sizes, badges, node cards (title 14/600, meta 11/400, padding .5rem .75rem; the node rule is now `button.de-node`, so it beats the generic button rule it used to lose to) and the side panel (24rem, card padding). New `heading` prop (`null` drops the package's own title so the host page title stands alone). The host's proposal slot is wrapped in `.de-host-slot`, so package button CSS no longer restyles the host's draft-box buttons. Primary teal and link styling apply only to native controls.
- feat: `DecisionEffects` takes a `components` prop (`Button`, `Input`, `Checkbox`). The Effects screen's buttons, scope toggle, zoom, tick-box and scope text box are drawn by the host's components when given; without it they stay native. Host controls carry `data-host-ui`, which turns the package's button CSS off for them.

## Unreleased - Review row says when a replacement chain was cut (DECISION-RIPPLE-ALERT-1 fix r1, 2026-12-06)

- contract (`contracts/decision-effects.json`): `Review` gains optional `chainCut` (`const: true`), present only when the flagged rule's source was replaced more than 64 times, so later changes could not be checked and a review mark cannot settle it. Additive; older readers ignore it.

## 2.0.20

What changes for a user: a presentation mode for demos hides delete buttons and shows relation labels as plain words. "Relations used" under an answer is one closed line for everyone. A decision's start reads "Decision in effect since". Cited records show their title, never a raw id.

## Unreleased - Presentation mode in the graph package, answer relations collapsed (DEMO-FRI-POLISH-1, 2026-12-03)

- Ask answer: "Relations used" is a closed disclosure with a count, `Relations used (N)`, for everyone; opening it shows the same rows. With `presentation` the relation labels read as words (`CONSOLIDATED_FROM` -> "consolidated from", exported `plainLabel`). `AskPanel` passes `presentation` through.
- Ask answer: the decision's date line reads "Decision in effect since" (was "In effect since"), so it is not read as the date the decision is about.
- `GraphExplorer`/`DetailPanel` take `presentation` (default false): no Delete Node footer, and `DecisionDetailBlock` `quietTools` draws "Find conflicts" as a plain button. Off = unchanged.
- Effects view: a host class `de-presentation` draws "Replace anyway", "Resolve conflict" and Save as plain buttons and "Discard" as the one filled button (`effects.css`). Off = unchanged.
- test: `tests/presentationMode.test.js` (new).

## Unreleased - Ask shows a cited record's title, never its raw id (BUG-WEB-ASK-RAW-IDS-1, 2026-12-02)

- fix (user-visible): the Ask answer, its "Why" text, the lead sentence and the notice show each citation as the cited record's short title (a note's first line, a decision's text up to its first clause break), in place of the raw id the server writes (`[dec_...]`, `【dec_...】`, `［...］`, lists, upper case, Unicode hyphens, a long unique prefix, or a bare `dec_`/UUID in the prose). The title opens the record the way its evidence row does (same `evidenceSelection` payload, id in `data-item-id`), and its tooltip holds the record's text. Only a citation that positively names a known record is replaced (fix r1). A server id (`dec_` + 12 hex, a UUID) that names no record the answer carries is shown as a small "source" marker with the id in its tooltip and `data-item-id`, never erased; other brackets (`[1]`, `[sic]`, `[LOAD-02]`) stay as text. Evidence rows show the record's text only in every view (the id column is gone). The server reply is not rewritten: API, SDK and MCP readers keep the ids.
- fix r1 (review r1 M1, M2): ordinary words that only look like ids (`mem_limit`, `item_count`) and the punctuation around a citation (`Per <title>—the launch moved.`) stay exactly as written; a prose dash no longer joins an id to the next word. Bare citations core accepts resolve like bracketed ones: a unique hex prefix of 8+ characters (`24d92391`) and a whole custom id with Unicode hyphens (`CT‑Q‑0587`), with core's whole-word and ambiguity rules (a prefix two records share names nothing). Back-to-back bracketed citations read as one list. CSS: `.sm-ask-citation-unresolved`.
- `answerRepeatsDecision` also recognises a record-only answer cited in any of those brackets.
- New module `src/core/askCitations.js` (`citableRecords`, `citationParts`, `citationLabel`, `citationTooltip`, `withoutCitations`). CSS: `.sm-ask-citation`; `.sm-ask-row-id` removed.
- test: `tests/askCitations.test.js` (built from a real reply on a throwaway story workspace); `tests/askPanel.test.js` older-server pin updated.

## 2.0.19

- Released with 2.0.19 or earlier: the blocks below shipped before 2.0.20.

## Unreleased - Ask shows related decisions and notes one per line (DEMO-1204-ASK-RELATED-LISTS-1, 2026-12-02)

- feat: when an ask answer carries `answer_lead` with `related_decisions` or `related_notes` (hosted, no decision recorded), `AskResult` shows the lead sentence, then a "Related decisions" block and a "Related notes" block, one item per line, each a row that opens its record like an evidence row. Ids address the rows and are never shown as text. An empty list shows no heading. Without the lists (Lite, older servers, every other answer) the plain `answer` is shown as before.
- `normalizeAskResponse` keeps `answer_lead`, `related_decisions`, `related_notes` (rows with no id or no text are dropped); new export `relatedLists`.
- test: `tests/askPanel.test.js`.
- fix r1: `answer_notice` is kept by `normalizeAskResponse` and shown below the lists, so the structured view says everything `answer` says. With the lists shown, Evidence rows show their text only (empty text reads "Untitled record"); the id stays in `data-item-id`. The plain-answer view of older servers is unchanged.

## Unreleased

- GRAPH-REFRESH-NOT-FULL-1 fix round, loading-cover class (2026-12-01, user-visible): once a graph is on screen, no refresh draws the "Loading knowledge graph..." cover over it again, whatever starts it (a progress-stream reconnect after a proxy drop or a 401, an `online` or tab-return resume past the 30 s freshness gate, `onGraphCleared`, an adapter change, time travel back to live, the Refresh button): the new data swaps in place. `useGraphData` alone decides: `loading` means nothing has been shown yet, so only the first load covers. A failed read over a shown graph keeps it (no list fallback, no error state, one WARNING). `onReconnect` always goes through `refreshIfStale`. Test: `tests/graphCoverClass.test.js` (slow adapter, every trigger, plus the real explorer with a dropped stream).

- GRAPH-REFRESH-NOT-FULL-1 (2026-12-01, user-visible): the graph's background refresh no longer redraws an unchanged graph. When the SDK answers from its ETag cache (`304`, the same response object), `useGraphData` stops there: no normalize, no coalesce, no publish. A background refresh never runs the list fallback (a failure keeps the current graph). A progress-stream reconnect refetches only when the last successful load is older than 30 s (`refreshIfStale`, `GRAPH_FRESH_MS`) and in the background. Needs `smart-memory-sdk-js` and service with GRAPH-REFRESH-NOT-FULL-1. Test: `tests/graphRefreshNotFull.test.js`.

- BUG-WEB-CONSOLE-ERRORS-2-4-1 bug 2 (2026-12-01, user-visible): the graph no longer asks `GET /memory/{id}/neighbors` for a decision the ordinary read hides (superseded, retracted, archived, retired), which answered 404 and logged it in the browser console. A replaced decision brought in by Expand now keeps the `status` its neighbour row carries; for such a decision Expand Neighbors is disabled with the reason shown (its links are in its history, Provenance), and Explore Hops and the hop view after Expand skip it instead of fetching (`isHistoryOnlyDecision` in `core/decisionStyles.js`). Current decisions expand as before. Test: `tests/historyOnlyDecisionExpand.test.js`.
- BUG-GRAPH-HOPS-ISOLATE-FIXES-1 post-land fix 1 (2026-12-01, user-visible): a node an Expand Neighbors or a fetched "Next hop" brought into a hop now follows the relation filter too: unticking its relation type in the left-hand filter takes it out of the hop (it dims, the hop count and "+N nodes" drop) instead of leaving it lit. `planSteppedHops` keeps a forced id only when a link of an allowed relation joins it to the hop before; its order (forced ids first, outside the per-hop cap) is unchanged. A relation type a fetch has just brought in counts as on or off by the user's choice at once (`useGraphFilters` gains `isRelationTypeActive`), so a new type does not lag a render behind.
- BUG-GRAPH-HOPS-ISOLATE-FIXES-1 (2026-12-01, user-visible): Explore Hops and Expand no longer offer or show a hidden extracted detail reached only through a relation type that is unchecked in the left-hand filter (`useMultiHopReplay` takes `reveal.edgeAllowed` from the host and skips such links when planning and when showing hidden steps). The count line ("N shown, M hidden, K links") now refreshes on isolate and Show all (the canvas count listens to `class` changes). Test: `tests/graphHopsIsolateFixes.test.js`.
- BUG-EFFECTS-DROPPED-REQ-ALSO-CONFLICT-1 (2026-12-01, user-visible): a preview may now list the rule a draft replaces under `conflicts` too, when the draft drops one of its requirements (core adds the row; its id is also in `drops`). Such a conflict is settled by that drop's Replace anyway or Cancel, never by its own choice: it counts in the commit bar's conflict total until Replace anyway is chosen, "Resolve conflict" opens only the judged conflicts, its conflict card is read-only (no "Keep both with a scope", which the server refuses for a replaced rule), and the commit sends `replace` for it once, as before (`useEffectsState.isDropConflict`, `unsettledConflicts`). No contract change. Tests: two cases in `tests/decisionEffects.browser.mjs` (fixtures `drop-conflict`, `drop-conflict-two`).
- UX-EFFECTS-ALL-DECISIONS-VIEW-1 fix r1 (2026-12-01, contract): route `effects_map` adds 503 `decision_map_timeout`. `MapInfo.totalIsLowerBound` now means the store held more candidates than the map read, so the total is at least this many.

- UX-EFFECTS-ALL-DECISIONS-VIEW-1 polish round 3 (2026-12-01, user-visible): the all-decisions map fills the canvas. Each area is laid out on its own, chains left to right, and the area boxes are packed in rows sized to the canvas (`mapLayout.packedLayout`); links between areas are straight card-to-card lines, and area titles are drawn above the links. The first paint fits the map with a maximum zoom of 1.2 (`EffectsViewport` `maxFit`). Cards have room for four lines and cut at a word with an ellipsis (`clipLabel`); the full text is in the hover title and the focused view, and stored data is unchanged. A draft is drawn in the area of the first decision it touches. The legend lists only what the view can draw (`mapLegendKeys`) and gains keys for Replaces, Draft would replace, Kept both (scoped), Settled conflict and Review ripple. Test: `tests/decisionMap.test.js`.
- UX-EFFECTS-ALL-DECISIONS-VIEW-1 (2026-12-01, user-visible): `DecisionEffects` gains `scope` ('all'|'one'), `map` and `onScope`, and `actions.onFocusDecision`. With `scope='all'` and a map it draws `DecisionMap`: every decision grouped in labelled area boxes, every link labelled by kind (replaces, depends on, conflicts, scoped), a date bar with Replay that shows the workspace as of any date, a result card and legend in the left column, and a draft highlighted among all the others. `focusGraph.mapWindow`, `EffectsCanvas` `groups`. Adapters gain `getDecisionMap`; contract `DecisionMap`, `MapInfo`, node `area`, edge kinds `contradicts` and `scoped`, route `effects_map`. Fixes on this screen: Replace anyway is no longer a bright primary button; the next-step text names Replace anyway or Cancel when a conflict and a dropped requirement are both open. Test: `tests/decisionMap.test.js`.
- UX-GRAPH-HIDE-EXTRACTED-BY-DEFAULT-1 (2026-12-01, user-visible): the graph opens with decisions and notes only; the extracted details (people, products, concepts and other things found inside notes) are hidden until "Show extracted details" in the toolbar is ticked, or Entity types "All" is pressed, and that choice is remembered in the browser (`graph:showExtracted`). The count line reads "N shown, M hidden". Two notes that both mention a hidden thing get one dashed, lighter link whose hover text names it ("Both mention ..."); rule and caps in `src/core/bridgeLinks.js` (a thing shared by more than 40 items is skipped, at most 3 such links per item and 400 in all). A search hit, a path, an Ask result or a shared link that lands on a hidden thing shows it. New optional `GraphExplorer` prop `extractedDetails: 'hidden'|'shown'` (default `'hidden'`) for hosts that want them on first. View only: nothing stored changes. Tests: `tests/hideExtractedDefault.test.js`.
- UX-GRAPH-HIDE-EXTRACTED-BY-DEFAULT-1 fix r1 (2026-12-01, user-visible): refining a search keeps a hidden thing shown for as long as it still matches (it used to blink off on every other keystroke). Dashed links are display only: Explore Hops, Next hop, the neighbour marking, Path and shared links walk the stored links, so a note reached through a hidden thing is two hops away, not one, and a path through a hidden thing shows that thing and lights its stored links. The dashed-link builder stops after 20,000 pair checks, most specific shared things first (a 1,000-note, 2,000-thing, 80,000-link graph: about 230 ms before, about 25 ms after), and the count line says "(dashed links capped)" when a cap cut them. The "N shown, M hidden, K links" line is now read from what the canvas draws (the "hide loose nodes" filter and streamed links included). Tests: `tests/hideExtractedFixR1.test.js`.
- BUG-GRAPH-HOP-BACK-FLASH-1 (2026-11-30, user-visible): Back in a hops view no longer flashes every node, and Explore Hops and Back no longer leave the canvas blank for about a third of a second. Back fades only the hidden step's nodes and the edges touching them (nothing is redrawn brighter than it was); the dim step no longer drops the nodes' opacity first, and the reveal starts at once instead of waiting behind the 350 ms fade. The timed search replay is unchanged. Test: `tests/hopBackNoFlash.test.js`.
- WEB-GRAPH-EFFECTS-IN-PANEL-1 (2026-11-30, user-visible when a host uses it): new optional `GraphExplorer` prop `renderDecisionAction(decisionId)`. The host's control is drawn in the decision panel next to Show ripple, in the ripple button style, and it stays keyboard reachable. It is called with the selected decision's id on a live graph only (not a snapshot). If the prop is absent, nothing is drawn. The package learns nothing about what the action does. Threaded through `DetailPanel` and `DecisionDetailBlock`. Test: `tests/decisionHostAction.test.js`.
- BUG-EFFECTS-API-DROPS-SUGGESTED-1: Documented how stored dependency marks select dashed or solid edges in the default effects view.
- GRAPH-EXPLORE-HOPS-ERGONOMICS-1 fix round 1 (2026-11-28, user-visible): Expand Neighbors classifies what it brought in the way the graph reader does: an item already on the graph keeps its type, a new one follows the service's `node_category`, and only a row with no category falls back to the memory-type guess. It switches on exactly those filter types, so a type the user switched off stays off unless Expand brought an item of it (`classifyNode` exported from `core/normalize`). Every neighbour the fetch returned is lit in the one-hop view, however many neighbours the node already had (the 50-per-hop cap no longer covers fetched items). The hop view re-plans whenever the left-hand filters change, so "hop N of M" and "+k nodes" match the canvas. A late Expand response still adds its data, but no longer replaces a view the user moved on to (another node selected, another exploration started, Show all). Escape clears the hop view only from inside that explorer or from the page itself, and never while its tab is hidden. At the last loaded step "Next hop" asks the server for the next step: one request per frontier node, at most 10 nodes (else "more than 10 nodes at this step, expand one of them"), each node fetched once. It shows what came back as the next hop, or "nothing further". Filter counts include expanded items. A stepped explore has no 200-hop limit. New: `planSteppedHops` (core), `useMultiHopReplay` options `fetchNeighbors`, `addNeighbors`, `rootRef`, `active` and returns `refreshStep`, `viewGeneration`; `useGraphInteraction` option `getViewToken`, returns `fetchNeighborRows`, `addFetchedRows`; `useGraphFilters` returns `streamedNodeMap`, `streamedEdgeMap`. Test: `tests/exploreHopsFixR1.test.js`.
- GRAPH-EXPLORE-HOPS-ERGONOMICS-1 fix 1 (2026-11-28, user-visible): Expand Neighbors is one hop, shown on the graph. After the fetch the node, its neighbours (entities included) and their links are highlighted with the same reveal Explore Hops uses and the rest is dimmed; "Next hop" and "Show all" then work as in Explore Hops. A neighbour is no longer hidden by a left-hand filter: its types are switched on in the filter panel (nothing the user had on is switched off). A link the graph already draws is not added a second time (the connections list counted it twice). `useGraphFilters` gains `revealTypes`; `useGraphInteraction` gains `onNeighborsLoaded`.
- GRAPH-EXPLORE-HOPS-ERGONOMICS-1 fixes 2 and 3 (2026-11-28, user-visible): Explore Hops is stepped by the user. It starts at the node, "Next hop" reveals one more step and "Back" hides it, with "hop N of M" and the count each step added. Nothing auto-plays, and a node is never revealed twice. "Show all" (also a click on empty canvas or on a dimmed node or link, and Escape) clears the dimming and shows the whole graph, node still selected, layout untouched. `useMultiHopReplay` loses its `graphData` option (it reads the canvas) and gains `step`, `nextHop`, `prevHop`, `showAll`; new `HopStepper` component. The search retrieval replay is unchanged.
- GRAPH-EXPLORE-HOPS-ERGONOMICS-1 fix 4 (2026-11-28, user-visible): in the node panel "Expand Neighbors" now sits directly above the connections list, the only place new items appear.
- Keep the drawn date visible while loading a selection, read once on drag release and cancel superseded requests. A range timeout enables the slider with the available dates.
- Read standing rules for the selected date and keep the last successful graph when a read fails.
- A known dropped requirement is shown on a partial check too: the card "Replaces <rule>. Drops: <requirement>." and its Cancel stay visible next to the coverage warning, and only "Replace anyway" waits until saving is possible (BUG-EFFECTS-CONFLICT-CHECK-INCONSISTENT-1 recheck M7).
- A draft that replaces a rule and drops one of its requirements shows "Replaces <rule>. Drops: <requirement>." in the commit bar with Replace anyway and Cancel. Save stays off until Replace anyway is chosen; the commit then sends `replace` for the old rule. Cancel discards the proposal. Contract: `Drop`, snapshot `drops`.
- Conflict check has five states (checked, partial, nothing to check, no related rule, failed); the commit bar says plainly what was covered, shows "N conflicts among M checked" on a partial check, and enables Save only when the check allows it.
- Node detail list and subsection spacing stays within the selected node.
- Conflict partners keep the red fill and border alongside their review tag.
- Node details omit empty fields and unnamed related buttons and trim visible text.
- Preview pills and canvas tags distinguish possible review from flagged obligations.
- Only saved decisions show the Decided date and lifecycle status.
- Each source note receives independent Dagre coordinates.
- Month ticks and a Today shortcut accompany the historical rules slider.
- Decision effects supports zoom, background drag and fit-to-neighbourhood.
- The conflict drawer labels the proposal and in-force date and accepts a user-entered scope.
- Draft results show counts, a next step, and an explicit save action after resolving conflicts.
- Decision effects now has a persistent sidebar, a bottom date bar and a detail drawer over the graph.
- DEMO-1204-RIPPLE-VIEW-FRAME-1 row 17 (2026-11-27, user-visible): in the effects view the decision that clashes with a proposal is filled red with a red border, not only tagged "× conflict".
- DEMO-1204-RIPPLE-VIEW-FRAME-1 row 14 (2026-11-27, user-visible): in the effects view a source note is drawn as a small grey chip, visibly secondary to a decision card.
- DEMO-1204-RIPPLE-VIEW-FRAME-1 row 21 (2026-11-27, user-visible): a decision's detail in the effects view now reads title, decided date, status pill, reason, options rejected, replaced, replaced by, depends on, depended on by, comes from. Related decisions and notes are links that open that node, and a field with no data is left out. No new API fields.
- Hosts can retain a graph view in memory. A background browser tab pauses the stream and canvas until visible again. Returning from another app view merges fresh data without moving existing nodes or the camera. Workspace type filters survive reloads.
- Draft conflict cards show checked and omitted rule counts. Incomplete and legacy previews cannot report clearance or save.
- The hosted preview response requires coverage. Draft effects report how many readable rules the conflict judge checked and how many were omitted.

- DEMO-1204-RIPPLE-NO-HOP-LIMIT-1 (2026-11-27, user-visible): ripples have no hop limit (OWNER 2026-11-27, verbatim: "no hop limit just no loops"). Contract: `decision-effects.json` `Review.hop` loses its `maximum` of 3 (still an integer of at least 1). The effects view draws, links (`R<hop>`) and tags ("R6 · needs review") a review mark at any hop; before, a mark past hop 3 was dropped in `focusWindow`, `graphLinks` and `nodeState`. The drawing caps stay (40 nodes, 12 per hop, with counts of the rest). Pairs with core `effects.py` on the same branch. Test: `tests/effectsNoHopLimit.test.js` (a six-hop chain). Consumers take the graph by `file:` link: rebuild or redeploy them to pick it up.
- The graph detail panel shows the selected decision’s lifecycle status. A decision without a status shows one neutral “Status not set” badge.
- The normal graph now offers **Show ripple** on saved decisions. Follow their effects across the current canvas, replay the wave, or clear the highlights. Reduced motion shows the final state immediately. A slow read abandoned by Clear or a decision switch no longer delays the next Show ripple.
- SAME-ANSWER-U5 (2026-11-27, user-visible): the Ask panel shows a "Current decision" block above the written answer when the answer carries one (`decision` from the hosted ask route): the rule as written, a "Replaced" line for each rule it replaced, a "Why" line with the recorded reason, and "In effect since" with the day it took effect. Clicking the block selects the decision the way an evidence row is selected. A non-empty `lanes_failed` adds one plain line that the answer may be incomplete. In a record-only workspace (`answers.decisions` = `record_only`) the answer is the rule itself, so it is not printed a second time. An answer with no `decision`, or a malformed one (not an object, no id or text), renders as before. `normalizeAskResponse` now builds `decision` and `lanes_failed` (text fields only, unknown fields dropped), so saved answers replay with their block; new exports `answerRepeatsDecision`, `DECISION_FIELDS`, `REPLACED_FIELDS`. UI only: the block is whatever the answer carried, nothing is cached. Test: `tests/sameAnswerPanel.test.js` renders raw bodies captured from the hosted ask route (`tests/fixtures/same-answer-u5/`). Consumers take the graph by `file:` link: rebuild or redeploy them to pick it up.
- BUG-GRAPH-VIEW-NO-REPLACES-LINK-1 (2026-11-26, user-visible): a replaced decision now arrives with its `status` (`superseded`), `supersedes` and `superseded_by`, so the graph draws it as retired with its replaces link instead of leaving the replacement alone.
- Decision effects now follow the host graph theme and default to dark. Conflict, replacement, review and suggested links retain their visual cues in both modes.

## 2.0.2

- UI-ORIGIN-UNKNOWN-NEUTRAL-1 (2026-11-25, user-visible): an unknown origin is shown plainly. No red dashed node border (the node looks like a user node), no red text and no "Untagged write path" sentence in the detail panel (it shows `unknown` in the normal colour), and the legend's unknown entry has a neutral swatch (the entry stays). `ORIGIN_BORDER_COLORS.unknown` is now `null` and `getOriginBorderColor('unknown')` returns `null`; the contract file still lists a colour for it and is unchanged. No data, filter or tier logic changed. Test: `tests/originUnknownNeutral.test.js`. Consumers (Studio, Insights, web, Obsidian) take the graph by `file:` link: rebuild or redeploy them to pick it up.

## 2.0.1

Version bump to 2.0.1, every SmartMemory repo reads the same version (REL-2.0-VERSION-BUMP-2.0.1-1).

## Unreleased

- DECISION-EFFECTS-GRAPH-1 adds effects reads, preview, commit and dependency changes to both adapters. The effects view displays suggested dependencies according to the workspace setting. The Conflicts toolbar button highlights connected decisions, and conflict arrows follow the visual contract.

- DECISION-EFFECTS-GRAPH-1 freezes the [Shape A decision effects contract](contracts/decision-effects.json) and registers the four routes in the [decision contract](contracts/decisions.json).

- OPS-UI-WIRING-AUDIT-1 (2026-11-25, user-visible): night wiring fixes rebased on main. Hidden controls stay hidden by default (UI-CONTROLS-AUDIT-1, UI-HIDE-TIME-SLIDER-1); when a host turns them on they now need an adapter that can do the job.
  - Graph selection links can focus directed relations. Export and local viewer controls explain renderer and daemon limitations.
  - Data-only graph views can explain why refresh, path, history, neighbor expansion and editing are unavailable.
  - Restore shared graph links and decision focus after the canvas loads, report clipboard failures, and wire decision chain highlighting.
  - Keep historical snapshots isolated from live graph updates and show loading, empty and error states.
  - Respect retrieval and daemon graph capabilities, surface entity and grounding failures, and preserve incoming neighbor direction.
- Decision effects now clears draft state on workspace changes, requires an explicit write policy, labels stale conflicts and pending resolutions, lists every overflow branch, and distinguishes loading from unavailable data.

- Added the opt-in decision effects view for a controlled `GraphExplorer`. Drafts show the retiring rule, conflicts and review hops. Hosts can supply date history, numbered source paths, result freshness and overflow counts. The new `enableDecisionEffects` prop defaults to `false`.

- UI-GRAPH-FILTER-PERSIST-1 (2026-11-23, user-visible): the left bar's memory-type, entity-type and relation-type choices (all, none or a specific set) now survive a refresh. Saved in `localStorage` under `graph:filters:<workspaceId>` (`graph:filters:default` when the host passes no `workspaceId`), shape `{v:1, memory, entity, relation}`. The unchecked set is saved, so a type that first appears later shows checked (a saved "none" stays none). A corrupt or unreadable value falls back to all-checked with one console WARNING, and unavailable storage (private mode) no longer breaks the panel, including the existing cascade-edge checkbox. `useGraphFilters(nodes, edges, persistKey)` takes the scope as a third argument; `GraphExplorer` passes its `workspaceId`. Test: `tests/graphFilterPersist.test.js`.

- UI-CONTROLS-AUDIT-1 graph fixes (2026-11-23, user-visible): four more controls are hidden by default until they work everywhere. `GraphExplorer` takes `enableEntityEditing` (detail panel: change entity type, rename, Remove grounding), `enableGrounding` (Ground and the Wikipedia picker), `enableDecisionTools` (decision Find conflicts and Load provenance) and `enableSvgExport` (Export > SVG), all default `false`; the "Replaying recording" banner now follows `showPlaybackBar`. **Hosts that want entity editing, grounding or decision tools back must pass the prop.** Fixed: decision "Highlight chain", "Clear" and the Supersedes / Superseded by ids now work (they were never wired); Path asks for the START then the END node and says "No path between these nodes" instead of staying silent; the Legend checkbox only appears when a node carries an origin (Lite nodes have none); Link says "Copied!" only when the clipboard write worked and a shared `#layout=` is used for the first layout. Not done here: Link filter restore, Lite `/graph/path` route, live-feed workspace (web app). Test: `tests/uiControlsFixGraph.test.js`.

- UI-HIDE-TIME-SLIDER-1 (2026-11-23, user-visible): the Time button, the time slider and the bottom live-feed bar are hidden by default until they are fully built. `GraphExplorer` takes `enableTimeTravel` (default `false`) and `showPlaybackBar` (default `false`). With `enableTimeTravel` off there is no Time button and no slider, and a past time in the URL (`#asof=...`) is ignored, so the live graph shows and no "Viewing: <date>" label can appear. With `showPlaybackBar` off the whole bar at the bottom of the canvas (status dot and ops/s, pause and expand, speed slider, event ticker, Replay) is not rendered. Nothing is deleted: pass the prop to bring either back. The detail panel's "Replay hops" is separate (`useMultiHopReplay`) and stays. Test: `tests/hideTimeSlider.test.js`.

- REL-CALLERS-ORIGIN-TAGS-1 (2026-10-26): `contracts/origin-contract.json` registers `mcp:memory_save`, `mcp:memory_save_document` and `mcp:memory_save_conversation` at tier 2 (exact keys, as `getOriginTier` looks them up). The legacy `mcp:memory_add` row stays. `mcp:memory_ingest` is not added: this file never carried it and has no comment saying it should. Test: `tests/originTiers.test.js`.

### Added (2026-10-24): UI-LIGHT-MODE-LM1-1

- **The graph follows the host's light/dark mode.** `GraphExplorer` takes `mode` (`'light'|'dark'`, default `'dark'`) and passes it to the style builder (`buildStyles`, alias of `getCytoscapeStyles`). Styles are re-applied in place on a change, with no relayout and no node moved. Light defaults: labels `#0f172a`, edges `#94a3b8`, selection border = the host's `--ring` (warns once and uses `#0f172a` when `--ring` is undefined). Memory and entity hues are unchanged. Edge labels use `#475569` and cluster labels `#475569` in light so they hold 4.5:1.
- **`graph.css` and the inline-style panels use design-system tokens** (`hsl(var(--token, <exact dark value>))`), so a standalone render is pixel-identical in dark and a host with the tokens loaded follows its theme. PNG/SVG export background and the drip-feed pulse follow the mode.
- **Tailwind chrome is paired** as `<light token class> dark:<original literal>`; dark output is unchanged. Needs the kit preset's `dark:` variant on the consumer.
- New `src/core/themeColors.js` helpers, plus `tests/lightMode.test.js` and `tests/lightModeExplorer.test.js` (light/dark diff probe, contrast rows, census and Tailwind class guard).

### Added (2026-10-22): E2E-CLASS-SELECTORS-1

- **Stable test ids on the explorer chrome.** Toolbar (`graph-toolbar`), Path button (`graph-path-button`, with `aria-pressed`), filter panel, canvas, operations bar, status dot and ops rate carry `data-testid`, so e2e no longer finds them by Tailwind classes.

### Fixed (2026-10-21): STUDIO-ONTOLOGY-GRAPH-FIRST-MOUNT-LAYOUT-1

- **A layout that stops before it placed the nodes now runs again instead of leaving them stacked.** New internal `checkedLayout.js` (`runCheckedLayout`) waits out a hidden document, and on `layoutstop` re-runs the layout (up to 2 times, one WARNING each, a final WARNING when it gives up) when no node moved and 2 or more share a position. `onStop` runs once. `useCytoscape.runLayout` and the `useDripFeed` quiet-settle layout (cola, `maxSimulationTime` 1200 ms, nodes seeded on their parent) both go through it, so a first-load layout stopped by its timer before the first animation frame, or fired while the tab is hidden, no longer marks itself done unplaced. smart-memory-web's `HopGraphPanel` and smart-memory-studio pick this up through the `file:` link. Tests: `tests/checkedLayout.test.js` (9 rows: 5 outcomes, hidden document, 2 cancel/destroy, and a class guard that no `src` file except `checkedLayout.js` calls `cy.layout(`).

### Fixed (2026-10-27): GRAPH-EXPAND-RADIAL-VS-RELAYOUT-1

- **Expanding a node's neighbours no longer triggers a full re-layout.** `addElements(elements, { relayout: false })` skips the count re-layout (default unchanged: it schedules). The neighbour-expand path passes it, so the radial placement around the expanded node stays and the rest of the graph does not move, instead of being replaced by an animated re-layout 250 ms later. Refresh merges and other adds are unchanged. Tests: `tests/countRelayout.test.js` (`shouldScheduleAfterAdd` rows and the expand call site).

### Fixed (2026-10-21): GRAPH-PKG-RELAYOUT-1

- **The graph lays out again when its node or edge count changes.** `useCytoscape` remembers the layout the user last ran and, after `mergeElements` or `addElements` adds or removes elements, re-runs that layout once (250 ms debounce, so a burst of merges is one layout) when the node or edge count differs from the last layout's. It works for every layout name (cose-bilkent, cola, dagre, concentric, grid, circle). Force layouts keep their current arrangement (`randomize: false`), and the camera follows the autofit toggle: on, the graph is re-fitted, off, pan and zoom stay where the user put them. It never runs on a container with no width or height, and never before a first layout has run. The drip-feed (`useDripFeed`) adds through `cy.add` and keeps its own quiet-settle layout, so streaming is unchanged. Also fixed: the hidden-to-visible re-layout always used cose-bilkent, so a dagre or grid graph changed layout when its tab was shown; it now re-runs the layout the user chose. New internal modules `countRelayout.js` (decisions and debounce) and `containerGate.js` (`containerHasArea`, still re-exported from `useCytoscape`). smart-memory-web's `HopGraphPanel` waits for bridge expansion to avoid the stacked-at-origin symptom; that workaround is no longer needed. Tests: `tests/countRelayout.test.js` (41 rows: count up/down/unchanged per layout name, 0x0, no width, no height, burst debounce, no layout before the first, request options per layout name).

### Fixed (2026-10-21): STUDIO-ONTOLOGY-GRAPH-LAYOUT-1

- **No layout runs against a 0x0 container.** `useCytoscape.runLayout` defers itself while the container has no width or no height (also re-checked inside the first-layout animation frame) and the container ResizeObserver runs the deferred layout when the container is sized; the observer now tracks area (width AND height) where it tracked width only, so a container that gains height alone is no longer missed, and it no longer fits a 0x0 box. `useDripFeed`'s quiet-settle layout skips a hidden container (the same observer re-lays out when it is shown). New exports `containerHasArea(cy)` and `planContainerResize(...)`. Consumers pick this up at their next build: smart-memory-studio (`RunInspector`: `PipelineDag`, `GraphExplorer`), smart-memory-web (`Memories.jsx` `GraphExplorer`, `HopGraphPanel`) and smart-memory-insights (`Graph.jsx` `GraphExplorer`), all through the `file:` link, `main` is `src/index.js`, no package build. Tests: `tests/containerLayoutGate.test.js` (14 rows: `containerHasArea` shapes, `planContainerResize` transitions).

### Fixed (2026-10-21): DEPS-SEC-FLOOR-GUARD-CLASS-1

- Test (security, DEPS-SEC-FLOOR-GUARD-CLASS-1): `tests/dependencyFloors.test.js` judges a declared range by the lowest version it admits, ordered by full semver precedence (a prerelease sorts below its release), instead of the first numeric triple after stripping the operator. `<6.4.3`, `<=6.4.3`, `^4.1.11-rc.0` and `^4.1.12 || 4.0.18` now fail a stable floor, range syntax the check cannot model fails closed, and installed versions use the same ordering. One row table covers the repros and each grammar form.

### Fixed (2026-10-20): STUDIO-RUN-INSPECTOR-EMPTY-GRAPH-1

- **`useReplayClock({ follow: true })` opens a finished run at its end state.** The inspector released events at their recorded wall-clock pace, so a run whose drips span 30 minutes showed an empty graph for 30 minutes. In follow mode every arriving event is released at once (`ReplayClock.advanceTo(ts)`: `now = max(now, ts)`, plus any event that arrived behind the released cursor, so an out-of-order arrival is never lost). `seek()` and `pause()` leave follow mode; the handle exposes `following`. Default `follow: false`, so existing callers are unchanged.
- **`maxGapSec` caps idle gaps during playback** (`new ReplayClock({ maxGapSec })`, `useReplayClock({ maxGapSec })`): when the next unreleased event is more than the cap beyond `now`, `tick()` jumps `now` to that event minus the cap. Tests: `tests/replayClock.test.js` (`advanceTo` and gap-cap row tables, 28 -> 42), new `tests/replayClockFollow.test.js` (5: the no-follow repro, follow, seek and pause leave follow, gap cap after a seek).

### Fixed (2026-10-20): STUDIO-RUN-INSPECTOR-STREAM-ERROR-1

- **`useReplayClock` accepts SDK `auth`.** The replay request now carries the live Authorization, the selected `X-Workspace-Id` and cookie credentials on every (re)connect, with SDK-owned 401 refresh, the same as `useGraphStream`. Before, the hook only took a static `token`, so a cookie/SSO session (Studio's Run Inspector) sent no workspace and `/memory/progress/stream` (team_required) answered 400/401 for every run, shown as "stream error" with 0 events. A static `token` still works when `auth` is absent. Tests: `tests/replayClockAuth.test.js` (workspace + credentials sent, a 404 is terminal and never retried, legacy token path).

### Fixed (2026-10-20): WEB-SEARCH-PERSIST-FU-1 (security)

- **Answer rows are built, never passed through (fix round 1).** `normalizeAskResponse` now constructs each evidence row as `{item_id, content}` and each relation row as `{source, type, target}` plus `source_id` and `target_id` only when both are non-empty text. Every field is a string or a finite number, and unknown fields are dropped (the contract rows are `additionalProperties: false`). Before, a relation `source_id` such as `{"toString":null}` from a saved answer survived and threw in `relationEdgeId` while AskResult rendered. Now that relation renders its labels and is not selectable. New exports `EVIDENCE_FIELDS` and `RELATION_FIELDS`. Tests: `tests/askPanel.test.js` (field class guard table: item_id, content, source_id and target_id each as `{"toString":null}`, an array, a nested object and NaN, plus type, source, target, unknown fields, and a declared-keys guard).
- **A malformed saved answer no longer crashes AskPanel.** `initialAnswer` now goes through `normalizeInitialAnswer` (new, exported from `core/askState.js`): the question must be a non-empty string, the result goes through `normalizeAskResponse` like a live answer, and a result with no answer text starts the panel empty. Before, `{question: 'q', result: {answer: 'partial'}}` threw in AskResult and a numeric question threw on submit. `normalizeAskResponse` also drops evidence rows whose id is not text and relation rows whose type is not text, and blanks a non-text `content`, `source` or `target`, so no object reaches the view as a React child. Live answers in the documented shape are unchanged. Tests: `tests/askPanel.test.js` (saved-answer table, response-shape table).

### Added (2026-10-19): WEB-SEARCH-PERSIST-1

- **AskPanel can start from a saved answer.** New optional props `initialAnswer` (`{question, result}`) and `onAnswerChange`. With both fields present the panel opens answered with that question and result, and `onAnswerChange` reports `{question, result}` when answered, else `null`, so a host page can keep the answer across navigation. Without the props nothing changes.

### Fixed (2026-10-19): UI-REFRESH-FU-M1

- **Graph tests run from any worktree.** `tests/helpers/dom.js` found jsdom through `../../../smart-memory-sdk-js/node_modules`, which only resolves from the main checkout, so a `.worktrees/<name>/` run failed before collection. It now resolves jsdom from the installed `node_modules/@smartmemory/sdk-js` link, so it works at any depth. Test helper only, no runtime change.

### Changed (2026-10-19) — DEPS-VITEST-4-GRAPH-1

- **vitest 3 -> 4 (`^4.1.11`).** The dev-only test runner moves to the release that clears its CRITICAL
  advisory (DEPS-AUDIT-1). Nothing smart-memory-web imports changes: vitest is a devDependency, and the
  475 existing tests are collected unchanged (same names, none removed). `vitest.config.js` now reads
  `import.meta.dirname` instead of `__dirname`, and sets the automatic JSX runtime through `oxc` on vite 8
  (vitest 4's vite; the `esbuild` key is ignored there), keeping `esbuild` for older vite. New
  `tests/dependencyFloors.test.js` pins vitest and every `@vitest/*` package at or above 4.1.11.
  Install note: npm 10.9.x crashes (`edgesOut`) resolving vitest >= 4.1.11; use npm 11.

### Fixed (2026-10-18) — UI-REFRESH-FU-2

- **The graph never refetches while the tab is hidden, from any entry point.** A refresh signal that
  arrived while the trailing fetch was already waiting for the tab to come back went straight to the
  adapter, so a save finishing after the user left the tab fetched in the background. Every signal
  now goes through one shared refresh scheduler (`src/core/refreshScheduler.js`, also used by
  smart-memory-web, byte for byte): a signal during a fetch gives exactly one trailing fetch, nothing
  runs while hidden, and one fetch runs when the tab is visible again. `useGraphData`'s own
  in-flight and dirty flags are gone.

### Fixed (2026-10-18) — UI-REFRESH-FU-1

- **A refresh signal that arrives during an in-flight graph fetch is no longer lost.** `useGraphData`
  used to mark the signal handled and skip the fetch while one was pending, so a save made during a
  focus or interval refresh stayed invisible until some later signal. A skipped trigger now marks
  the data dirty, and when the pending fetch settles (success or error) exactly one trailing fetch
  runs, waiting for the tab to be visible first. No extra fetch when nothing arrived during the
  flight, and no loop.

### Fixed (2026-10-17) — UI-REFRESH-1

- **The graph refreshes without a page reload.** New `GraphExplorer` prop `refreshSignal`
  (passed to `useGraphData(adapter, { refreshSignal })`): when it changes, the graph is refetched
  in the background. No loading flash, a failed refresh keeps the current graph and logs a
  warning, unchanged data keeps the same arrays, and a background fetch never stacks on one that
  is still running. Fetches carry a latest-request guard, so a slow older response cannot
  overwrite a newer one.
- **A refresh merges in place instead of rebuilding the canvas** (`src/internal/graphMerge.js`).
  Surviving nodes keep their position, selection and runtime classes (their data and
  data-derived classes update), new nodes are seated beside a neighbour instead of at the graph
  origin where they stacked out of sight, deleted elements are removed, and an edge whose
  endpoint is missing is skipped with a warning instead of throwing out of `cy.add()`.
- **A node type that first appears after a filter toggle is shown.** Turning one type off used to
  snapshot "the active types", so every later type (the first decision, a new entity or relation
  type) was filtered out. The filter now records what was turned off. "Deselect all" still means
  "show only what I pick".
- New tests: `tests/graphMerge.test.js`, `tests/graphFilters.test.js`, `tests/graphDataRefresh.test.js`.

### Fixed (2026-10-15) — GRAPH-KEY-DELETE-1

- **Graph keyboard shortcuts no longer act outside the graph.** `GraphExplorer` listened for
  Delete/Backspace and Cmd/Ctrl+A on `window`, so in a host app (Obsidian's note editor, any
  rich-text field) Cmd+A then Backspace deleted every visible memory from the backend, and one
  stray Backspace deleted a clicked node. The shortcuts now live on the explorer root (focusable,
  `tabIndex=0`) and fire only while the root itself has focus, never from a field, editor or
  button, and Cmd/Ctrl+A is no longer `preventDefault`ed in the host.
- **Deleting nodes asks first.** Keyboard Delete/Backspace and the selection toolbar's Delete
  button open an in-graph confirm that names the count ("Delete 37 memories from SmartMemory?").
- **A failed backend delete no longer removes the node.** Only nodes whose delete succeeded leave
  the graph; failures stay (and stay selected) with a visible "Could not delete N of M items"
  alert. A graph with no adapter reports that it is read-only instead of dropping nodes locally.
  The DetailPanel stays open when its single-node delete fails.
- **`hideSelectionToolbar` now also disables keyboard deletion**, so a host that hides the
  destructive toolbar (Obsidian does) has no keyboard back door.
- `SearchBar`'s Cmd/Ctrl+K and Escape listen on its explorer (the host window only when it is
  rendered standalone), so a host editor keeps its own Cmd/Ctrl+K. Fix round 1: every graph
  shortcut, inside the explorer or out, now yields to any other editable element (input, textarea,
  select, contenteditable, the DetailPanel rename input). Cmd/Ctrl+K from the rename input used to
  steal focus, and the blur saved the half-typed label to the backend. Only the search input itself
  keeps Cmd/Ctrl+K.
- New `src/core/graphKeyboard.js` (pure rules) and `tests/graphExplorerKeyboard.test.js`.

## 1.5.0 — 2026-09-27

### Fixed (2026-09-25) — UI-IDLE-DISCONNECT-1

- Added injectable fetchFn transport and GraphExplorer auth/workspaceId props. Streams now use SDK session recovery, backoff, cursor resume, visibility/online recovery, replay deduplication, and scoped cleanup. Existing static-token/local adapters remain supported.

### Removed (2026-09-04) — PLAT-PUSH-SSE-1

- **`GraphExplorer`'s `wsUrl` prop.** It was declared and never read: the component moved
  to Server-Sent Events some time ago and the WebSocket endpoints it named no longer exist.
  Passing it was a no-op, which made hosts believe they had configured streaming when they
  had not. `wsToken` survives as a deprecated alias for `sseToken` for the one caller that
  still passes it (smart-memory-studio); pass `sseToken` instead.

### Added (2026-09-04) — DIST-LITE-9 Ask Panel

- **`AskPanel`** — a question box over `POST /memory/ask`. Renders the answer, an optional
  reasoning disclosure, the memories it was grounded in, and the relations it used. Needs
  only an `adapter` prop, has no viewer-specific imports and no dependency on
  `GraphExplorer`: a host places the two side by side and connects them through `onSelect`.
- **`AskResult`** — the pure presentational half, exported so a host can drive its own
  state. `AskPanel` is a thin container over it.
- **`onSelect(id, meta)`** — evidence rows pass `(item_id, {kind:'evidence', item})`;
  relation rows pass `(edgeId, {kind:'relation', relation, sourceId, targetId})` where
  `edgeId` is `${source_id}->${target_id}:${type}`, the same id `normalizeAPIResponse`
  builds. A relation the server sent without node ids renders but is not clickable —
  guessing an id would silently select the wrong edge.
- **`ask(question, {limit, reasoning})`** on `createFetchAdapter` and `createSDKAdapter`.
  The SDK adapter falls back to raw HTTP when the installed SDK predates `memories.ask`.
- **`core/askState.js`** exported from the index: `askReducer`, `runAsk`,
  `normalizeAskResponse`, `relationEdgeId`, `evidenceSelection`, `relationSelection` and
  the status constants, so a host can build its own ask UI over the same contract.
- Ask-panel styles in `graph.css`, self-contained so a host needs no Tailwind for it.

### Fixed (2026-09-04)

- **Component tests could not render.** vitest's esbuild transform defaulted to the classic
  JSX runtime, so any test that rendered a component died on `React is not defined` while
  every consuming app built fine. `vitest.config.js` now sets `jsx: 'automatic'`.

## 0.2.13

### Added (2026-08-13) — GRAPH-MULTIHOP-VIZ-1 G3

- **`hopReplayPlan.js` (new, pure).** The frame/timing plan `useMultiHopReplay` used to derive
  internally, extracted so BOTH hop groupings drive one animation driver: `buildReplayPlan`
  (frames, colours, delays), `buildBfsHopNodeSets` (the BFS derivation lifted out of the hook),
  and the exported `HOP_COLORS` / `HOP_DELAY_MS`. The hook now holds no grouping logic at all.
  BFS timing is unchanged and pinned by test: a seeded plan reproduces the shipped schedule
  exactly (start node at t=0, hop *i* at *i*x700ms). An unseeded retrieval plan renders hop 0 at
  t=0 rather than leaving a blank leading beat.
- **`useMultiHopReplay().startRetrievalReplay(hopNodeSets)`.** Second entry point taking
  precomputed groups (from `groupByRetrievalHop`) instead of BFS. Also returns `replayMode`
  (`'bfs' | 'retrieval'`) and `frameCount`, and now clears its timers on unmount — a replay
  started just before a route change kept firing into a destroyed canvas.
- **`assignBridgesToHops(hopGroups, bridges)`** in `retrievalHops.js`. Places bridge nodes
  (entities shared by several results) on the hop timeline at the earliest hop of any result they
  touch. Multi-hop chains THROUGH entities, which are never search results, so without this the
  hops render as disconnected clusters. A bridge touching no grouped result is dropped, never
  defaulted into hop 0 — the same refusal unstamped results get.
- **`GraphExplorer` props `hopGroups` + `autoReplayKey`.** Drive a retrieval-hop replay from a
  caller-supplied grouping; a changed key re-plays. Both are grouping-source-agnostic — the
  component never learns what a search result is. No new DATA prop was needed: controlled mode
  (`data`, no `adapter`) already existed.

### Fixed (2026-08-13, incl. Codex adversarial-review findings) — mostly pre-existing in `useMultiHopReplay`

- **`stopReplay` threw and left the canvas permanently dimmed.** It animated
  `{'border-color': null}`; Cytoscape lowercases every animated value as a colour string, so the
  restore aborted with `Cannot read properties of null (reading 'toLowerCase')` and every element
  stayed at opacity 0.08 with no way back. Latent before this release (only a user click reached
  it), immediate once autoplay did. Colours are now removed via `removeStyle`, never animated to
  null.
- **Edges lit before their endpoints.** The `visited` set was fully populated before the first
  frame fired, so an edge into a hop-3 node drew bright at hop 1 against a still-dimmed endpoint.
  The code contradicted its own comment ("connecting to previously-revealed nodes"); the comment
  was right. Reveal is now progressive, and edges within a single hop are drawn too.
- **The hop indicator showed at most 4 dots and mislabelled retrieval hops.** Dot count came from
  `HOP_COLORS.length` via `hopStats`, so a 6-hop replay lost two beats; it now comes from
  `frameCount`. Frame 0 is labelled `start` only in BFS mode — in retrieval mode it is `hop 0`,
  the original query's own result set.

- **`removeStyle` does not cancel an in-flight Cytoscape animation.** An element stopped
  mid-reveal simply finished and reapplied its hop colour *after* the restore had run, so the
  `border-color` fix above was necessary but not sufficient. `cy.elements().stop(true)` now
  precedes both a reset and a re-run. Reset also clears every replay-owned bypass (`opacity`,
  `border-width`, `border-color`, `line-color`, edge `width`) once the fade completes, instead of
  leaving the canvas on animated values the stylesheet no longer controls.
- **A running replay was not cancelled when the canvas data was replaced.** New `cancelReplay()`
  (abandon without the restore animation, for when the animated elements are about to be replaced),
  fired by `GraphExplorer` on data identity change. Without it, an earlier run's timers kept driving
  the hop indicator and recolouring ids shared with the new data — and if the new data never started
  a replay, the old one ran to completion over it.
- **`assignBridgesToHops` could justify a bridge with another bridge.** Assigned bridges were
  written into the same map used as provenance evidence, so a bridge attached only to *another*
  bridge silently inherited a hop, contradicting the function's stated rule. Evidence is now an
  immutable result-only map, input groups are deduped by earliest hop while cloning, and dropped
  orphan/malformed bridges WARN rather than vanishing.

Neither of the first two was reachable by unit test (this package's vitest environment is `node`,
with no DOM and no Cytoscape canvas); both were found by mounting the real component against a
real captured multi-hop payload in a browser. The bridge-provenance regression is mutation-tested:
reintroducing it fails exactly two of the new tests. 28 new tests, 353 across the package.

## 0.2.12

### Fixed (2026-08-12, Codex adversarial-review findings on 0.2.11) — GRAPH-MULTIHOP-VIZ-1

- **`shouldEnterRetrievalReplay` decided on the raw max hop, not the deduped groups.**
  `[a@hop0, a@hop2]` has a raw max of 2, but earliest-hop dedup groups it to
  `[['a'], [], []]` — every follow-up frame empty. Replay was entered and played two
  blank hops, the same degenerate animation the hop-0-only rule exists to refuse. It now
  decides on the grouping (does any hop >= 1 still hold results?), and its warning
  distinguishes "the planner did not chain" from "every follow-up hop held only
  duplicates".
- **An implausible `hop_index` could crash or freeze the page.** `groupByRetrievalHop`
  allocates a dense `max + 1` array, so a single row carrying `hop_index: 4294967295`
  threw `RangeError: Invalid array length`, and smaller values forced huge allocations.
  This is reachable because core deliberately preserves a pre-existing `hop_index`, so a
  stale value written by an older build can reach the client. Values above the new
  exported `MAX_HONOURED_HOP` (64) are now treated as unstamped, with a WARNING.

New tests cover out-of-order duplicates (`[a@2, a@0]`, which exercises the move/splice
branch the original suite never reached), duplicate-move ordering, the dedup-collapse
replay refusal, and the absurd-hop guard. 26 tests here, 325 across the package.

## 0.2.11

### Added (2026-08-12) — retrieval-hop grouping (GRAPH-MULTIHOP-VIZ-1)

- **`src/core/retrievalHops.js`**: `groupByRetrievalHop`, `maxRetrievalHop`,
  `shouldEnterRetrievalReplay`. Groups search results by the hop that surfaced them,
  read from `metadata.hop_index` (stamped by core's `MultiHopSearch.execute()`).

  This is deliberately a **sibling of, not a replacement for, `multiHopBfs.js`**. That
  module groups by graph distance from a clicked node ("what is near this?"); this one
  groups by retrieval provenance ("how did the search get here?"). They disagree — a
  result first surfaced at retrieval hop 2 may sit one edge away in the graph, or be
  unconnected in the loaded subgraph. Only the retrieval grouping demonstrates
  multi-hop retrieval, so both feed the same animation as separate inputs.

  Two behaviours are contract, not incidental: the returned array is indexed **by hop
  number** (a hop that surfaced nothing leaves an empty slot, so hop N keeps its colour
  and timing regardless of hop N-1), and `shouldEnterRetrievalReplay` refuses a
  hop-0-only set — animating one group produces a single degenerate frame that reads as
  a bug. The refusal warns, since the results *were* stamped and the caller expecting an
  animation deserves to know why there isn't one; an absent `hop_index` stays silent
  because that is just an ordinary single-hop search.

  Results with no `hop_index` are skipped rather than bucketed into hop 0 — bucketing
  would silently assert they were directly retrieved.

  20 tests. No existing behaviour changed; `useMultiHopReplay`'s BFS path is untouched.

## 0.2.10

### Fixed (2026-07-15, adversarial-review finding on 0.2.9)

- **Per-event re-render amplification**: the 0.2.9 kind-agnostic log enqueued a React state
  update for every staged event in every `usePipelineDag` instance — including `PipelineDag`'s
  internal instance, which discards `eventsByStage`, and including `graph.node`/`graph.edge`
  drip events that arrive in the thousands. New `collectEvents: false` option (used by
  `PipelineDag`) skips accumulation entirely, and `shouldLogEvent` excludes the drip kinds
  (`LOG_EXCLUDED_KINDS`) from the log — the 50-row cap bounds memory, these bound update load.

## 0.2.9

### Changed (2026-07-15)

- **RunLogPanel / `usePipelineDag`**: the per-stage event log (`eventsByStage`) is now
  kind-agnostic — every progress event that names a stage is kept (latest 50 per stage),
  not just `kind=pipeline.stage`. Studio wrapper-job events (`studio.job`, e.g. relink)
  now appear in the Run Inspector log; previously they were fetched by the replay clock
  and silently dropped at render. The DAG state machine and node error tooltips
  (`statusByStage`/`errorByStage`) remain derived from `pipeline.stage` events only.
- **RunLogPanel rows** render `payload.message` when present and tag non-`pipeline.stage`
  kinds (e.g. `[studio.job]`) so interleaved wrapper rows are distinguishable.
- New pure helper `appendStagedEvent` (+ `MAX_EVENTS_PER_STAGE`) exported from
  `core/pipelineDagState`, with unit coverage in `tests/runLogPanel.test.js`.

## 0.2.6

### Changed (CORE-DECISION-PROVENANCE-LOOKUP-1, 2026-05-23)

- **`contracts/decisions.json`** (source-of-truth) extended with `_list_active_params` block documenting the new optional `provenance_memory_id` query parameter on `GET /memory/decisions`. No `Decision` schema changes; visual + lifecycle surface unchanged. Mirror at `contracts/decisions.json` (monorepo root) updated in sync. Thin feature-folder extension contract at `smart-memory-docs/docs/features/CORE-DECISION-PROVENANCE-LOOKUP-1/decision-provenance-contract.json` documents the consumer wiring (REST, MCP, Python SDK, JS SDK).

## 0.2.5

### Fixed

- **DetailPanel:** Hide the Origin section for entity nodes (`category === 'entity'`). Entities don't carry an `origin` field in core; the panel was rendering "unknown" / dashed-red chip for them, which conflated "field absent" (correct, by schema) with "untagged write path" (a real producer bug). Memory items still show the chip and the "Untagged write path" hint when their origin is genuinely `unknown`.

## 0.2.4

### Changed

- **Toolbar:** Removed the "Select" selection-mode toggle from the menubar. Per-node click + Delete-key shortcut still work; `selectionMode`/`onSelectionModeChange` props remain on the component for any external controller.

### Added

- **DetailPanel:** New optional `onDelete(nodeId)` prop renders a sticky-footer "Delete Node" button with inline Confirm/Cancel. Footer is hidden when the prop is omitted, so embeds can opt out (same pattern as `hideSelectionToolbar`). `GraphExplorer` wires this to a single-node deletion that reuses the same backend routing as multi-select delete (`adapter.deleteNode` for `category === 'memory'`, `adapter.deleteEntityNode` otherwise), then closes the panel.

## 0.2.3

### Added

- **Optional `theme` prop on `<GraphExplorer>`** — opt-in per-consumer canvas theming without affecting other apps. Shape: `{ mode: 'light'|'dark', palette?: { node, edge, label, labelOutline, selectionBorder } }`. `palette` fields are direct CSS colors (hex, rgb(), named, or live values from `getComputedStyle`); each field overrides the corresponding mode default. `palette.node` collapses the per-type memory/entity/grounding fills to one color while preserving size differentiation. Annotation overlays (search match, contradictions) keep their signal colors regardless of theme. Theme changes re-apply at runtime via `cy.style().fromJson(...).update()` keyed on the serialized theme. Default behavior unchanged when `theme` is omitted — web/studio/insights render identically. Used by smart-memory-obsidian to mirror Obsidian's `--graph-node`/`--graph-line`/`--graph-text` CSS variables.

## Unreleased

- Repo references renamed `smartmemory-*` -> `smart-memory-*` in docs, scripts and config (INFRA-REPO-RENAME-1).

### Added

- **VIS-DECISION-1 (Wave-2, Stream F): Decision memory as a first-class graph citizen.**
  - New `contracts/decisions.json` — single-source-of-truth for decision visual + lifecycle: shape (`hexagon`), per-status colors/border styles (active=solid emerald, superseded=dashed amber, retracted=dotted red, pending=dashed slate, unknown=dashed red), `SUPERSEDES`/`CONFLICTS_WITH` edge styling, contradiction overlay tokens, and a frozen `_routes` map mirroring `smart-memory-service/memory_service/api/routes/decisions.py`.
  - New `src/core/decisionStyles.js` exporting `DECISION_STATUSES`, `DECISION_EDGE_STYLES`, `DECISION_OVERLAY`, `DECISION_TYPES`, `resolveDecisionStatus()`, `isDecisionNode()`, plus class-name constants. Resolver logs `WARN` once when a decision arrives without a recognized status (per `rules/no-silent-degradation.md`) and renders the distinct "unknown" border.
  - New `src/components/DecisionDetailBlock.jsx` — DetailPanel sub-block for decisions: status badge with contract color, decision-type, reinforcement/contradiction counts, supersession chain block (prev/next links + "Highlight chain" button), conflicts panel (lazy-loaded via `adapter.findDecisionConflicts`), provenance block (lazy-loaded via `adapter.getDecisionProvenance`).
  - `internal/cytoscapeStyles.js` extended: hexagon decision node with status-driven border (amber dashed when superseded, dotted red when retracted), `decision-contradiction` overlay class (pulsing red ring), `decision-chain-highlight` class for canvas chain emphasis, `SUPERSEDES`/`CONFLICTS_WITH` edge styling.
  - `internal/cytoscapeConvert.js` extended: pass-through for `status`, `decision_type`, `supersedes`, `superseded_by`, `reinforcement_count`, `contradiction_count`; auto-applies `decision-status-{key}` class.
  - `adapters/fetchAdapter.js` + `adapters/sdkAdapter.js`: new `listActiveDecisions`, `getDecision`, `getDecisionProvenance`, `getDecisionCausalChain`, `findDecisionConflicts` methods (SDK falls back to underlying http when `client.decisions.*` is missing).
  - `components/Toolbar.jsx`: optional `Conflicts` button (visible when `onToggleContradictionOverlay` is provided).
  - `contracts/graph-colors.json` extended with `decisionStatus` and `decisionEdges` blocks (mirrored to legacy `/contracts/graph-colors.json`).
  - 22 new tests in `tests/decisionStyles.test.js` (15) + `tests/decisionAdapter.test.js` (7). All 277 vitest tests pass; perf-sanity logs `[perf] decision-styled 200-node init: <8 ms` (well under the 4s ceiling). The 2.2k-node SCALE-SMOKE-1 baseline (`styleEnabled:false`) is unaffected because decision styles are skipped when styling is disabled.

- **SCALE-SMOKE-1 (Wave-1, Stream D): multi-hop BFS cap + perf smoke.**
  - New `src/core/multiHopBfs.js` exporting `bfsExpand({ startId, adjacency, maxHops, maxNodesPerHop })` and `buildAdjacency(edges)`. Default cap is **100 nodes per hop**. Cap firing logs `WARNING` with `{ hop, requested, kept, dropped, maxNodesPerHop, startId }` and surfaces `truncated: true` on the per-hop result so the UI can render a "+N more" affordance without re-querying. Pure / dependency-free.
  - New `tests/fixtures/codebase-200k.json` — 2,202 nodes / 6,580 edges generated from the SmartMemory monorepo by `tests/fixtures/build-codebase-fixture.mjs`. Real-codebase fixture for layout + BFS perf work.
  - New `tests/perfCytoscape.test.js` (6 tests) and `tests/multiHopBfs.test.js` (13 tests). Perf tests run cose-bilkent headless against the fixture and emit real measurements via `[perf]` log lines.
  - **Findings (see `PERF-NOTES.md`):** cose-bilkent on the 2.2k-node fixture measures ~32.5 s initial (10.8× over the <3 s bar) and ~8.2 s incremental on a 500-node subset (16.4× over the <500 ms bar). Per `rules/no-silent-degradation.md` the target bars are **not** lowered — perf assertions use a 60 s regression ceiling and the real numbers print on every run. Recommended follow-ups: fcose swap, viewport culling, VIS-GRAPH-13 cluster aggregation, off-main-thread layout, persisted-position cache.

- **VIS-PIPELINE-DAG-1: Live pipeline DAG view + shared replay clock.** New public exports: `PipelineDag`, `ReplayScrubBar`, `RunLogPanel`, `useReplayClock`, `usePipelineDag`, `ReplayClock`, `eventTimestamp`, `extractionEntityToData`, `extractionRelationToData`, `deriveStageStatus`, `fillNeverEntered`, `PIPELINE_DAG_UI_STATES`, `formatReplayTime`.
  - **`<PipelineDag>`** — Cytoscape DAG renderer (left-to-right dagre layout) showing pipeline-stage topology with live frontier animation. Per-UI-state glyph prefixes (○ pending, ▶ active, ✓ complete, ⤼ skipped, ⏱ timed_out, ✗ errored, · never_entered) for color-blind a11y. `onNodeClick(stageId)` and `onNodeHover(stageId, {uiState, error})` callbacks; hover state re-emits when underlying status/error change so tooltips don't go stale.
  - **`useReplayClock({runId})`** — shared replay clock for synchronizing multiple views on one playhead. Pure `ReplayClock` state machine with `(run_id, seq)` dedupe (per PLAT-PROGRESS-1) and seq tie-breaker for same-`ts` events. React wrapper exposes a **stable handle identity** + `subscribe(cb)` for fanout + `subscribeReset(cb)` for seek-backward correctness (sticky terminal states are wiped before re-released events arrive).
  - **`<ReplayScrubBar clock={clock}>`** — pause/play, 0.5×/1×/2× speed, seek slider, elapsed/total labels.
  - **`<RunLogPanel eventsByStage stageFilter onClearFilter>`** — sorted progress event log with optional per-stage filter.
  - **`<GraphExplorer clock={clock}>`** — new optional `clock` prop. When set: subscribes via `clock.subscribe`/`subscribeReset` instead of opening its own SSE; bypasses `useDripFeed` (applies elements directly to Cytoscape so pause is lockstep); `onGraphCleared` wipes the canvas instead of re-fetching live state. Backward-compatible — clock-less usage unchanged.
  - **`useGraphStream({clock})`** — same clock contract; clock reset wipes ALL stream internals (`batchRef`, `canonicalMapRef`, `opsTimestampsRef`, `recordingBufferRef`, all timers); `pipeline.dag` events classified for log consumers.
  - **`eventToGraphNode(data, payload)` / `eventToGraphEdge(data, payload)`** — new optional `payload` arg surfaces `payload.original_ts` on the GraphNode/GraphEdge for replay-clock pacing. Backward-compatible (single-arg callers unchanged).
  - 49 new tests across `pipelineDagState`, `replayClock`, `replayClockIntegration`, `useGraphStreamClock`, `extractionDrip`, and `runLogPanel`. 236/236 vitest, zero regressions.
  - Codex CLEAN after 2–3 rounds per phase. Notable catches: stable handle identity (50ms unsubscribe storm avoided), TDZ ReferenceError on first render, hover-tooltip stale-refresh, drip-feed pause-lockstep gap.

### Changed — BREAKING

- **CORE-MEMORY-DYNAMICS-1 M1b: `working` → `pending` in graph-colors contract.** `contracts/graph-colors.json` memoryTypes key renamed from `"working"` to `"pending"` (color preserved at `#fb923c`). Mirrors the same rename in `smart-memory-insights/contracts/` and the monorepo-root legacy `contracts/` directory.

## 0.2.1 (2026-03-26)

### Fixed
- Refresh/operation scrub no longer drops active filter or isolation dimming (setElements/mergeElements now restore dimming state)
- WebSocket-streamed nodes now respect active filters (addElements re-applies dimming after adding)
- Hoisted filter/isolation refs to stable declaration order for consistent state restoration

## 0.2.0 (2026-03-26)

### Added
- Origin provenance visualization (CORE-ORIGIN-1 Phase 4)
  - Color-coded node borders by origin prefix (evolver=amber, code=green, conversation=indigo, enricher=teal, hook=gray, import=blue, unknown=red dashed, user=none)
  - Origin display in node detail panel with tier label
  - OriginLegend component (visible by default in GraphExplorer)
  - Origin extraction in normalize.js with triple fallback for backend compat
  - `getOriginPrefix()`, `getOriginBorderColor()`, `getOriginTier()`, `getTierLabel()` utilities
  - `originPrefixes` section in graph-colors.json contract
  - `origin-contract.json` with full origin taxonomy and tier assignments

## 0.1.0 (2026-02-17)

Initial release — extracted from `smart-memory-viewer`.

### Added
- 11 React components: GraphExplorer, DetailPanel, FilterPanel, SearchBar, Toolbar, OperationsBar, CytoscapeCanvas, NodeTooltip, WikipediaOverlay, ReplayButton, TimeTravelSlider
- 8 React hooks: useGraphData, useGraphFilters, useGraphStream, useGraphInteraction, useDripFeed, useUrlState, useConnectionStatus, useEntityCorrections
- 2 adapter factories: createFetchAdapter (raw fetch), createSDKAdapter (JS SDK stub)
- Core utilities: graph colors, constants, event classification, normalization, coalescing, wikipedia search, PNG/SVG export, event recording
- Canonical GraphNode/GraphEdge types with single conversion boundary to Cytoscape
- 24 unit tests for classifyEvent and eventTransform
