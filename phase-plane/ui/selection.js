// Which trajectory the time-series tab (ui/tabs/series.js) shows, shared with the Trajectory tool.
// index: the seed (app.state.seeds) picked by a click on its trajectory; null follows the last one started.
// preview: the start being dragged right now ([x, y]) or null; the tab shows it live, without a period.
// hit(px, py): the seed whose trajectory passes within a few pixels of a screen point, or −1. The tab sets it while it
// is open and clears it when it closes, so the tool picks trajectories only then.
// changed(): the tool calls it after changing preview or index; the tab sets it.
export const traj = { index: null, preview: null, hit: null, changed: null };
