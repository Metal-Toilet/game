'use strict';

// Shared projection setup for the build scripts (spec 012).  Keep every
// projection constant here so build-world and build-relief cannot drift.

const d3 = require('d3-geo');
const { geoImagoBlock } = require('d3-geo-polygon');

const scale = 760 / (2 * Math.sqrt(3));
const projection = geoImagoBlock().scale(scale).translate([750, 380]);
const geoPath = d3.geoPath(projection);
const tileWidth = Math.round(760 * Math.sqrt(3) * 10) / 10;

const roundPath = (value) =>
  value ? value.replace(/-?\d+\.\d+/g, (n) => String(Math.round(Number(n) * 10) / 10)) : '';
const project = (lon, lat) => projection([lon, lat]);

module.exports = { projection, geoPath, project, roundPath, tileWidth };
