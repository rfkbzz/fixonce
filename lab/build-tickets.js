const fs = require('fs'), path = require('path');
const { build } = require('./families');
const dir = path.join(__dirname, 'tickets'); fs.mkdirSync(dir, { recursive: true });
const all = build();
all.forEach(t => fs.writeFileSync(path.join(dir, t.id + '.json'), JSON.stringify(t, null, 1)));
console.log(all.length + ' tickets écrits dans ' + dir);
