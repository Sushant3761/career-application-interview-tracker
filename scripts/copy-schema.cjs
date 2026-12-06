const fs = require('node:fs');
const path = require('node:path');

const source = path.resolve(__dirname, '../backend/database/schema.sql');
const destination = path.resolve(__dirname, '../dist/database/schema.sql');
fs.mkdirSync(path.dirname(destination), { recursive: true });
fs.copyFileSync(source, destination);
