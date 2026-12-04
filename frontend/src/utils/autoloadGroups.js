// Autoload groups travel as one CSV string (config key AUTOLOAD_GROUPS):
// "[Name]" starts a group, "[Name]*" a group that loads at startup after the
// base list; the following items are its entries (slots, paths or "!<ms>" delays).
export function parseGroups(csv) {
  const groups = [];
  for (const raw of String(csv || '').split(',')) {
    const item = raw.trim();
    if (!item) continue;
    const header = /^\[(.*)\](\*?)$/.exec(item);
    if (header) groups.push({ name: header[1], autostart: header[2] === '*', entries: [] });
    else if (groups.length) groups[groups.length - 1].entries.push(item);
  }
  return groups;
}

export const cleanGroupName = (name) => String(name || '').replace(/[,[\]\r\n*]/g, ' ').replace(/\s+/g, ' ').trim();

export function serializeGroups(groups) {
  return groups
    .filter((group) => cleanGroupName(group.name))
    .flatMap((group) => [`[${cleanGroupName(group.name)}]${group.autostart ? '*' : ''}`, ...group.entries])
    .join(',');
}
