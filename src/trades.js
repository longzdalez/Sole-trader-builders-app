// Trade packs. One app engine, built once per trade (VITE_TRADE at build time). Each pack gives the app its own
// name, colours, home-screen icon, header pattern, materials catalogue (with common sizes and amounts),
// merchants to look prices up at, and calculators for that trade.
//
// Catalogue items: [name, unit, sizes, amounts?]. amounts fall back to the unit's usual amounts (AMOUNTS).
// Calculators: inputs [{k, l, unit, def}], and out(v) => rows [{l, v, unit, add?: {name, size, unit, qty}}].
// A row with `add` can be added straight to a price list.

export const AMOUNTS = {
  m: [1, 5, 10, 25, 50, 100], each: [1, 2, 5, 10, 20, 50], box: [1, 2, 5, 10], bag: [1, 5, 10, 20, 40],
  sheet: [1, 5, 10, 20, 40], roll: [1, 2, 5, 10], tin: [1, 2, 4, 6], length: [1, 5, 10, 20, 50],
  tonne: [0.5, 1, 2, 5, 10], 'm²': [1, 5, 10, 20, 50], 'm³': [0.5, 1, 2, 5], pack: [1, 2, 5, 10], pallet: [1, 2, 4], tube: [1, 5, 10, 20],
}
// What a unit is called after an amount: "25 m", "5 bags"
export const UNIT_WORD = { m: 'm', each: '', box: 'box', bag: 'bag', sheet: 'sheet', roll: 'roll', tin: 'tin', length: 'length', tonne: 't', 'm²': 'm²', 'm³': 'm³', pack: 'pack', pallet: 'pallet', tube: 'tube' }
// "each", "a metre", "a bag": for prices
export const perUnit = u => ({ each: 'each', m: 'a metre', 'm²': 'a m²', 'm³': 'a m³', tonne: 'a tonne', box: 'a box' }[u] || `a ${u}`)
export function amountText(qty, unit) {
  const w = UNIT_WORD[unit] ?? unit
  if (!w) return `× ${qty}`
  if (['m', 't', 'm²', 'm³'].includes(w)) return `${qty} ${w}`
  return `${qty} ${w}${qty === 1 ? '' : (w === 'box' ? 'es' : 's')}`
}

const up = n => Math.ceil(n - 1e-9)
const r1 = n => Math.round(n * 10) / 10
const r2 = n => Math.round(n * 100) / 100
const num0 = v => { const n = parseFloat(String(v ?? '').replace(/[^0-9.\-]/g, '')); return isNaN(n) ? 0 : n }

const MERCHANTS = {
  screwfix: ['Screwfix', 'https://www.screwfix.com/search?search='],
  toolstation: ['Toolstation', 'https://www.toolstation.com/search?q='],
  wickes: ['Wickes', 'https://www.wickes.co.uk/search?text='],
  bq: ['B&Q', 'https://www.diy.com/search?term='],
  google: ['Google Shopping', 'https://www.google.com/search?tbm=shop&q='],
}
const merchants = keys => keys.map(k => MERCHANTS[k])

// ---------------- Builder (the original app: stays at the site's root) ----------------
const builder = {
  id: 'builder', trade: 'Builder', appName: 'TradeSolo', defaultName: 'My Builders', prefix: 'st_', idb: 'sole',
  theme: { k: 'green', l: 'Green & orange', main: '#2f7a57', accent: '#ff9f55' },
  glyph: 'door', pattern: 'bricks',
  folderIdeas: 'e.g. Groundwork, First fix, Second fix',
  merchants: merchants(['screwfix', 'toolstation', 'wickes', 'bq', 'google']),
  catalogue: [
    { c: 'Timber', i: [['CLS stud', 'length', ['38×63 2.4m', '38×89 2.4m', '38×63 3.0m', '38×89 3.0m']], ['C24 joist', 'length', ['47×100 3.6m', '47×150 3.6m', '47×200 4.8m', '47×225 4.8m']], ['Treated batten', 'length', ['25×38 3.6m', '25×50 4.8m']], ['OSB3 board', 'sheet', ['9mm', '11mm', '18mm']], ['Plywood', 'sheet', ['12mm', '18mm', '25mm']]] },
    { c: 'Blocks and bricks', i: [['Facing bricks', 'each', ['Red multi', 'Buff', 'Engineering'], [100, 250, 500, 1000]], ['Concrete blocks', 'each', ['100mm 7N', '140mm 7N', 'Aircrete 100mm'], [10, 50, 100, 200]], ['Lintel', 'each', ['1.2m', '1.5m', '1.8m', '2.1m']]] },
    { c: 'Sand, cement, aggregates', i: [['Cement', 'bag', ['25kg']], ['Building sand', 'bag', ['Bulk bag', 'Small bag']], ['Sharp sand', 'bag', ['Bulk bag', 'Small bag']], ['MOT type 1', 'bag', ['Bulk bag']], ['Ballast', 'bag', ['Bulk bag']]] },
    { c: 'Boards and insulation', i: [['Plasterboard', 'sheet', ['12.5mm 2.4×1.2', '15mm 2.4×1.2', 'Moisture 12.5mm']], ['PIR insulation', 'sheet', ['50mm', '75mm', '100mm']], ['Mineral wool roll', 'roll', ['100mm', '170mm']]] },
    { c: 'Fixings', i: [['Wood screws', 'box', ['4×40', '5×70', '6×100']], ['Frame fixings', 'box', ['8×80', '10×100']], ['Joist hangers', 'each', ['47×150', '47×200'], [5, 10, 20, 50]], ['No-nails adhesive', 'tube', ['310ml']]] },
  ],
  calcs: ['bricks', 'concrete', 'boards', 'paint'],
}

// ---------------- Electrician ----------------
const electrician = {
  id: 'electrician', trade: 'Electrician', appName: 'Electrician', defaultName: 'My Electrical', prefix: 'el_', idb: 'el',
  theme: { k: 'electric', l: 'Charcoal & yellow', main: '#1f2a44', accent: '#f5c400' },
  glyph: 'bolt', pattern: 'circuit',
  folderIdeas: 'e.g. First fix, Second fix, Consumer unit',
  merchants: merchants(['screwfix', 'toolstation', 'bq', 'google']),
  catalogue: [
    { c: 'Cable', i: [
      ['Twin & earth cable', 'm', ['1.0mm²', '1.5mm²', '2.5mm²', '4mm²', '6mm²', '10mm²', '16mm²']],
      ['3 core & earth cable', 'm', ['1.0mm²', '1.5mm²']],
      ['SWA armoured cable', 'm', ['1.5mm² 3 core', '2.5mm² 3 core', '4mm² 3 core', '6mm² 3 core', '10mm² 3 core', '16mm² 3 core']],
      ['Flex', 'm', ['0.75mm² 3 core', '1.0mm² 3 core', '1.5mm² 3 core', 'Heat resistant 1.5mm²']],
      ['Earth cable', 'm', ['6mm²', '10mm²', '16mm²']],
      ['Meter tails', 'm', ['16mm²', '25mm²']],
      ['Data cable', 'm', ['Cat6', 'Cat5e'], [10, 50, 100, 305]],
      ['Alarm / bell cable', 'm', ['4 core', '6 core']],
    ] },
    { c: 'Consumer units and protection', i: [
      ['Consumer unit', 'each', ['10 way dual RCD', '14 way dual RCD', '18 way dual RCD', '6 way RCBO ready', '10 way RCBO ready', 'Garage unit']],
      ['MCB', 'each', ['6A B', '10A B', '16A B', '20A B', '32A B', '40A B']],
      ['RCBO', 'each', ['6A B', '16A B', '20A B', '32A B', '40A B']],
      ['RCD', 'each', ['63A 30mA', '80A 30mA', '100A 30mA']],
      ['Surge protection (SPD)', 'each', ['Type 2']],
      ['Isolator switch', 'each', ['100A double pole', '45A cooker', '20A DP fused spur']],
    ] },
    { c: 'Sockets and switches', i: [
      ['Double socket', 'each', ['White', 'White with USB', 'Brushed chrome', 'Black nickel', 'Outdoor IP66']],
      ['Single socket', 'each', ['White', 'Brushed chrome']],
      ['Light switch', 'each', ['1 gang 2 way', '2 gang 2 way', '3 gang 2 way', 'Dimmer', 'Intermediate']],
      ['Fused spur', 'each', ['Switched', 'Unswitched', 'With neon']],
      ['Cooker switch', 'each', ['45A with socket', '45A plain']],
      ['Shaver socket', 'each', ['Dual voltage']],
      ['Grid switch', 'each', ['1 gang', '2 gang']],
    ] },
    { c: 'Back boxes and containment', i: [
      ['Metal back box', 'each', ['1 gang 25mm', '1 gang 35mm', '2 gang 25mm', '2 gang 35mm', '2 gang 47mm']],
      ['Dry lining box', 'each', ['1 gang 35mm', '2 gang 35mm', '1 gang 47mm', '2 gang 47mm']],
      ['Surface pattress', 'each', ['1 gang', '2 gang']],
      ['Mini trunking', 'length', ['16×16 3m', '25×16 3m', '38×16 3m']],
      ['Conduit', 'length', ['20mm 3m', '25mm 3m']],
      ['Cable clips', 'box', ['1.0/1.5mm²', '2.5mm²', '6mm²', '10mm²']],
      ['Cable ties', 'pack', ['200mm', '300mm']],
      ['Grommets', 'pack', ['20mm']],
    ] },
    { c: 'Lighting', i: [
      ['LED downlight', 'each', ['Fire rated warm white', 'Fire rated cool white', 'Fire rated IP65', 'Colour switchable'], [1, 4, 6, 10, 20]],
      ['Ceiling rose', 'each', ['Standard', 'Loop in']],
      ['Batten light', 'each', ['LED 18W', 'LED 24W']],
      ['Outdoor light', 'each', ['Wall LED', 'With PIR', 'Floodlight']],
      ['LED tape', 'm', ['12V warm', '24V warm', '24V RGB'], [1, 2, 5, 10]],
      ['LED driver', 'each', ['12V 30W', '24V 60W', '24V 100W']],
      ['Smoke alarm', 'each', ['Mains with battery backup', 'Heat alarm', 'CO alarm']],
    ] },
    { c: 'Connectors and sundries', i: [
      ['Wago connectors', 'box', ['221-412 (2 way)', '221-413 (3 way)', '221-415 (5 way)']],
      ['Junction box', 'each', ['20A 3 terminal', '30A 4 terminal', 'Maintenance free']],
      ['Earth sleeving', 'pack', ['3mm', '6mm']],
      ['Insulation tape', 'pack', ['Mixed colours', 'Brown', 'Blue']],
      ['Fire sealant', 'tube', ['310ml']],
      ['Cable glands', 'pack', ['20mm SWA', '25mm SWA']],
      ['Earth clamp', 'each', ['BS951']],
    ] },
    { c: 'EV and outdoor', i: [
      ['EV charger', 'each', ['7kW tethered', '7kW untethered']],
      ['Outdoor isolator', 'each', ['20A IP66', '40A IP66']],
      ['Outdoor socket', 'each', ['Double IP66', 'Single IP66']],
    ] },
  ],
  calcs: ['cable', 'voltdrop', 'firstfix'],
}

// ---------------- Plumber ----------------
const plumber = {
  id: 'plumber', trade: 'Plumber', appName: 'Plumber', defaultName: 'My Plumbing', prefix: 'pl_', idb: 'pl',
  theme: { k: 'copper', l: 'Blue & copper', main: '#1f5f9e', accent: '#d9783a' },
  glyph: 'drop', pattern: 'pipes',
  folderIdeas: 'e.g. Bathroom, Heating, Boiler',
  merchants: merchants(['screwfix', 'toolstation', 'bq', 'google']),
  catalogue: [
    { c: 'Pipe', i: [['Copper pipe', 'length', ['15mm 3m', '22mm 3m', '28mm 3m', '15mm 2m', '22mm 2m']], ['Plastic pipe', 'length', ['15mm 3m', '22mm 3m', '15mm coil 25m', '22mm coil 25m']], ['Waste pipe', 'length', ['32mm 3m', '40mm 3m', '50mm 3m']], ['Soil pipe', 'length', ['110mm 3m', '110mm 4m']], ['Overflow pipe', 'length', ['21.5mm 3m']]] },
    { c: 'Fittings', i: [['Elbow', 'each', ['15mm push-fit', '22mm push-fit', '15mm end feed', '22mm end feed', '15mm compression', '22mm compression']], ['Tee', 'each', ['15mm push-fit', '22mm push-fit', '22×15 reducing', '15mm compression', '22mm compression']], ['Straight coupler', 'each', ['15mm', '22mm', '28mm']], ['Tap connector', 'each', ['15mm × 1/2"', '15mm × 3/4"']], ['Pipe clips', 'pack', ['15mm', '22mm']], ['Pipe inserts', 'pack', ['15mm', '22mm']]] },
    { c: 'Valves', i: [['Isolating valve', 'each', ['15mm', '22mm']], ['Stop tap', 'each', ['15mm', '22mm']], ['Gate valve', 'each', ['15mm', '22mm', '28mm']], ['TRV', 'each', ['15mm angled', '15mm straight']], ['Lockshield valve', 'each', ['15mm angled']], ['Drain off cock', 'each', ['15mm']]] },
    { c: 'Heating', i: [['Radiator', 'each', ['600×600 double', '600×1000 double', '600×1200 double', '500×800 single', 'Towel rail 1200×500']], ['Radiator brackets', 'pack', ['Standard', 'Double panel']], ['Inhibitor', 'each', ['1L']], ['Magnetic filter', 'each', ['22mm']], ['Pipe insulation', 'length', ['15mm', '22mm']]] },
    { c: 'Bathroom and kitchen', i: [['Basin waste', 'each', ['Click clack', 'Slotted', 'Unslotted']], ['Bottle trap', 'each', ['32mm']], ['Bath waste', 'each', ['Pop up', 'Plug and chain']], ['Shower tray waste', 'each', ['90mm']], ['Kitchen sink waste', 'each', ['Single bowl', 'With washing machine spigot']], ['Toilet pan connector', 'each', ['Straight', 'Offset', '90°']], ['Fill valve', 'each', ['Bottom entry', 'Side entry']], ['Flush valve', 'each', ['Dual flush']]] },
    { c: 'Sundries', i: [['PTFE tape', 'pack', ['12mm']], ['Solder', 'each', ['Lead free 500g']], ['Flux', 'each', ['100g']], ['Silicone', 'tube', ['White sanitary', 'Clear']], ['Jointing compound', 'each', ['200ml']]] },
  ],
  calcs: ['pipe', 'radiator', 'paint'],
}

// ---------------- Roofer ----------------
const roofer = {
  id: 'roofer', trade: 'Roofer', appName: 'Roofer', defaultName: 'My Roofing', prefix: 'rf_', idb: 'rf',
  theme: { k: 'slate', l: 'Slate & terracotta', main: '#3f4a57', accent: '#c8553d' },
  glyph: 'tiles', pattern: 'tiles',
  folderIdeas: 'e.g. Strip, Felt and batten, Tiling, Leadwork',
  merchants: merchants(['screwfix', 'toolstation', 'wickes', 'google']),
  catalogue: [
    { c: 'Tiles and slates', i: [['Concrete interlocking tile', 'each', ['Marley Modern', 'Redland 49', 'Double Roman'], [50, 100, 500, 1000]], ['Plain tile', 'each', ['Clay', 'Concrete'], [100, 500, 1000, 2000]], ['Natural slate', 'each', ['500×250', '600×300'], [100, 250, 500, 1000]], ['Fibre cement slate', 'each', ['600×300'], [100, 250, 500]], ['Ridge tile', 'each', ['Half round', 'Angle', 'Dry ridge'], [5, 10, 20, 40]], ['Verge', 'each', ['Dry verge unit', 'Dry verge left', 'Dry verge right'], [5, 10, 20]]] },
    { c: 'Battens and membrane', i: [['Treated batten', 'length', ['25×38 4.8m', '25×50 4.8m', '25×50 3.6m']], ['Breathable membrane', 'roll', ['1m × 50m', '1.5m × 50m']], ['Counter batten', 'length', ['25×38 3.6m']], ['Eaves carrier tray', 'each', ['1.5m'], [5, 10, 20]]] },
    { c: 'Lead and flashings', i: [['Lead flashing', 'roll', ['Code 4 150mm × 3m', 'Code 4 240mm × 3m', 'Code 5 300mm × 3m', 'Code 4 390mm × 6m']], ['Lead clips', 'pack', ['Copper', 'Lead']], ['Lead sealant', 'tube', ['380ml']], ['Patination oil', 'each', ['0.5L']]] },
    { c: 'Flat roof', i: [['EPDM rubber', 'm²', ['1.14mm']], ['OSB3 deck', 'sheet', ['18mm']], ['EPDM adhesive', 'tin', ['Deck 5L', 'Bonding 5L']], ['Trims', 'length', ['Drip trim', 'Kerb trim', 'Wall trim']], ['GRP topcoat', 'tin', ['Grey 5kg']]] },
    { c: 'Fascia, soffit and gutter', i: [['Fascia board', 'length', ['225mm 5m', '300mm 5m']], ['Soffit board', 'length', ['150mm 5m', '300mm 5m']], ['Gutter', 'length', ['112mm half round 4m', '112mm square 4m']], ['Downpipe', 'length', ['68mm round 2.5m', '68mm square 2.5m']], ['Gutter union', 'each', ['Half round', 'Square']], ['Running outlet', 'each', ['Half round', 'Square']]] },
    { c: 'Fixings', i: [['Slate nails', 'box', ['Copper 30mm', 'Alloy 38mm']], ['Tile clips', 'box', ['Interlocking', 'Eaves']], ['Batten nails', 'box', ['65mm galv']], ['Roofing screws', 'box', ['Stainless 50mm']]] },
  ],
  calcs: ['roof', 'gutter'],
}

// ---------------- Bricklayer ----------------
const bricklayer = {
  id: 'bricklayer', trade: 'Bricklayer', appName: 'Bricklayer', defaultName: 'My Brickwork', prefix: 'bk_', idb: 'bk',
  theme: { k: 'brick', l: 'Brick & sand', main: '#8f3727', accent: '#e0b06a' },
  glyph: 'bricks', pattern: 'bricks',
  folderIdeas: 'e.g. Footings, Outer skin, Inner skin',
  merchants: merchants(['screwfix', 'toolstation', 'wickes', 'google']),
  catalogue: [
    { c: 'Bricks', i: [['Facing bricks', 'each', ['Red multi', 'Buff', 'Smooth red', 'Reclaimed'], [100, 250, 500, 1000, 2000]], ['Engineering bricks', 'each', ['Class B red', 'Class B blue'], [100, 250, 500, 1000]], ['Common bricks', 'each', ['Standard'], [100, 500, 1000]], ['Brick pallet', 'pallet', ['Facing 400', 'Facing 500']]] },
    { c: 'Blocks', i: [['Dense block', 'each', ['100mm 7N', '140mm 7N', '215mm 7N'], [10, 50, 100, 200]], ['Aircrete block', 'each', ['100mm', '140mm'], [10, 50, 100, 200]], ['Trench block', 'each', ['275mm', '300mm'], [10, 20, 50]], ['Padstone', 'each', ['440×215×100', '215×140×100'], [1, 2, 4, 10]]] },
    { c: 'Sand and cement', i: [['Cement', 'bag', ['25kg OPC', '25kg masonry'], [1, 5, 10, 20, 40]], ['Building sand', 'bag', ['Bulk bag', 'Small bag']], ['Sharp sand', 'bag', ['Bulk bag', 'Small bag']], ['Hydrated lime', 'bag', ['25kg']], ['Mortar plasticiser', 'each', ['5L']], ['Mortar colour', 'each', ['Black', 'Buff', 'Red']]] },
    { c: 'Steel and lintels', i: [['Cavity lintel', 'each', ['1.2m', '1.5m', '1.8m', '2.1m', '2.4m', '3.0m']], ['Concrete lintel', 'each', ['100×65 1.2m', '100×140 1.8m']], ['Wall ties', 'box', ['Cavity 200mm', 'Cavity 250mm', 'Housing']], ['Wall starter kit', 'each', ['Stainless']], ['Brick reinforcement', 'roll', ['100mm 20m']]] },
    { c: 'DPC and cavity', i: [['DPC roll', 'roll', ['100mm × 30m', '150mm × 30m', '300mm × 30m']], ['Cavity tray', 'each', ['Standard', 'Stop end']], ['Weep vent', 'pack', ['Black', 'Buff', 'Terracotta']], ['Cavity closer', 'length', ['50-100mm 2.4m']], ['Cavity insulation', 'pack', ['100mm full fill', '50mm partial fill']], ['Air brick', 'each', ['Terracotta', 'Plastic', 'Periscope']]] },
  ],
  calcs: ['bricks', 'concrete', 'pier'],
}

// ---------------- Plasterer ----------------
const plasterer = {
  id: 'plasterer', trade: 'Plasterer', appName: 'Plasterer', defaultName: 'My Plastering', prefix: 'ps_', idb: 'ps',
  theme: { k: 'plaster', l: 'Grey & plaster pink', main: '#4e5d6c', accent: '#f09a8f' },
  glyph: 'trowel', pattern: 'trowel',
  folderIdeas: 'e.g. Boarding, Skimming, Rendering',
  merchants: merchants(['screwfix', 'toolstation', 'wickes', 'google']),
  catalogue: [
    { c: 'Plaster', i: [['Multi-finish', 'bag', ['25kg'], [1, 5, 10, 20, 40]], ['Board finish', 'bag', ['25kg']], ['Bonding coat', 'bag', ['25kg']], ['Hardwall', 'bag', ['25kg']], ['One coat', 'bag', ['Thistle 25kg', 'Easi-fill 10kg']]] },
    { c: 'Boards', i: [['Plasterboard', 'sheet', ['12.5mm 2.4×1.2', '9.5mm 2.4×1.2', '15mm 2.4×1.2', '12.5mm 1.8×0.9']], ['Moisture board', 'sheet', ['12.5mm 2.4×1.2']], ['Fire board', 'sheet', ['12.5mm 2.4×1.2', '15mm 2.4×1.2']], ['Acoustic board', 'sheet', ['15mm 2.4×1.2']], ['Insulated board', 'sheet', ['37.5mm', '52.5mm']], ['Cement board', 'sheet', ['12.5mm 1.2×0.8']]] },
    { c: 'Beads and tape', i: [['Angle bead', 'length', ['2.4m', '3.0m', 'Thin coat 2.4m']], ['Stop bead', 'length', ['10mm 3m', '3mm 2.4m']], ['Scrim tape', 'roll', ['50mm × 90m']], ['Render bead', 'length', ['Stop 2.5m', 'Bellcast 2.5m']], ['Expanded mesh', 'sheet', ['2.5m × 0.7m']]] },
    { c: 'Render', i: [['Silicone render', 'bag', ['25kg white', '25kg coloured']], ['Base coat', 'bag', ['25kg']], ['Sand and cement render', 'bag', ['25kg']], ['Render primer', 'tin', ['15L']]] },
    { c: 'Sundries', i: [['PVA', 'tin', ['5L', '25L']], ['Blue grit', 'tin', ['10L']], ['Drywall screws', 'box', ['25mm', '32mm', '38mm']], ['Dot and dab adhesive', 'bag', ['25kg']], ['Corner tape', 'roll', ['30m']]] },
  ],
  calcs: ['boards', 'skim', 'render'],
}

// ---------------- Carpenter / joiner ----------------
const carpenter = {
  id: 'carpenter', trade: 'Carpenter', appName: 'Joiner', defaultName: 'My Joinery', prefix: 'cp_', idb: 'cp',
  theme: { k: 'oak', l: 'Burgundy & pine', main: '#6d2340', accent: '#f0b35a' },
  glyph: 'square', pattern: 'grain',
  folderIdeas: 'e.g. First fix, Second fix, Kitchen',
  merchants: merchants(['screwfix', 'toolstation', 'wickes', 'bq', 'google']),
  catalogue: [
    { c: 'Structural timber', i: [['C24 joist', 'length', ['47×100 3.6m', '47×150 3.6m', '47×150 4.8m', '47×200 4.8m', '47×225 4.8m']], ['CLS stud', 'length', ['38×63 2.4m', '38×89 2.4m', '38×63 3.0m', '38×89 3.0m']], ['Treated timber', 'length', ['47×50 3.6m', '47×75 3.6m', '47×100 4.8m']], ['Batten', 'length', ['25×38 3.6m', '25×50 4.8m']]] },
    { c: 'Sheet materials', i: [['OSB3', 'sheet', ['11mm', '18mm']], ['Plywood', 'sheet', ['9mm', '12mm', '18mm', '25mm']], ['MDF', 'sheet', ['6mm', '12mm', '18mm', 'Moisture resistant 18mm']], ['Chipboard flooring', 'sheet', ['18mm T&G', '22mm T&G']], ['Hardboard', 'sheet', ['3mm']]] },
    { c: 'Mouldings and doors', i: [['Skirting', 'length', ['Torus 119mm', 'Ogee 144mm', 'Chamfered 94mm', 'Square edge 119mm']], ['Architrave', 'length', ['Torus 69mm', 'Ogee 69mm', 'Chamfered 57mm']], ['Door lining', 'each', ['32×115', '32×138']], ['Door stop', 'length', ['12×38 2.1m']], ['Internal door', 'each', ['762mm', '686mm', '838mm', 'Fire door 762mm']], ['Door hinges', 'pack', ['3" pair', '4" pair', 'Fire rated 4"']], ['Latch', 'each', ['Tubular 64mm', 'Bathroom lock']]] },
    { c: 'Kitchen and fit out', i: [['Worktop', 'length', ['Oak 3m', 'Laminate 3m', 'Laminate 4.1m']], ['Worktop bolts', 'pack', ['150mm']], ['Kitchen plinth', 'length', ['150mm 3m']], ['Shelf', 'length', ['Pine 18×225 2.4m', 'MDF 18×300 2.4m']], ['Cabinet hinges', 'pack', ['Soft close 35mm']]] },
    { c: 'Fixings and glue', i: [['Wood screws', 'box', ['4×40', '4×50', '5×70', '6×100']], ['Nails', 'box', ['Lost head 50mm', 'Oval 40mm', 'Round wire 75mm']], ['Frame fixings', 'box', ['8×80', '10×100']], ['Joist hangers', 'each', ['47×150', '47×200'], [5, 10, 20, 50]], ['Wood glue', 'each', ['1L PVA', 'Polyurethane 750ml']], ['Grab adhesive', 'tube', ['310ml']]] },
  ],
  calcs: ['timber', 'joists', 'studwall'],
}

// ---------------- Decorator ----------------
const decorator = {
  id: 'decorator', trade: 'Decorator', appName: 'Decorator', defaultName: 'My Decorating', prefix: 'dc_', idb: 'dc',
  theme: { k: 'roller', l: 'Purple & teal', main: '#4f3a82', accent: '#2fc4b2' },
  glyph: 'roller', pattern: 'roller',
  folderIdeas: 'e.g. Lounge, Hall stairs landing, Outside',
  merchants: merchants(['screwfix', 'toolstation', 'wickes', 'bq', 'google']),
  catalogue: [
    { c: 'Paint', i: [['Emulsion', 'tin', ['Matt white 2.5L', 'Matt white 5L', 'Matt white 10L', 'Silk white 5L', 'Colour 2.5L', 'Colour 5L']], ['Trade contract matt', 'tin', ['White 10L', 'Magnolia 10L']], ['Gloss', 'tin', ['White 750ml', 'White 2.5L']], ['Satinwood', 'tin', ['White 750ml', 'White 2.5L']], ['Undercoat', 'tin', ['White 750ml', 'White 2.5L']], ['Masonry paint', 'tin', ['White 10L', 'Colour 5L']], ['Primer', 'tin', ['Wood 750ml', 'Stain block 500ml', 'Mist coat 10L']]] },
    { c: 'Wallpaper', i: [['Wallpaper', 'roll', ['Standard 10m', 'Lining paper 1000 grade', 'Lining paper 1400 grade'], [1, 4, 6, 10, 20]], ['Paste', 'pack', ['Ready mixed 4.5kg', 'Powder 30 roll']]] },
    { c: 'Prep', i: [['Filler', 'tube', ['Fine surface 330g', 'Multi purpose 1kg', 'Flexible 310ml']], ['Decorators caulk', 'tube', ['White 310ml']], ['Sandpaper', 'pack', ['80 grit', '120 grit', '180 grit', '240 grit']], ['Sugar soap', 'each', ['1L']], ['Masking tape', 'roll', ['25mm', '38mm', '50mm'], [1, 3, 6, 12]], ['Dust sheet', 'each', ['Cotton 12×9', 'Plastic']]] },
    { c: 'Rollers and brushes', i: [['Roller sleeve', 'each', ['9" medium pile', '9" short pile', '12" medium pile', '4" mini']], ['Roller frame', 'each', ['9"', '12"']], ['Brush', 'each', ['1"', '1.5"', '2"', '3"']], ['Paint kettle', 'each', ['Plastic']], ['Roller tray', 'each', ['9"', '12"', 'Scuttle']], ['Extension pole', 'each', ['1-2m']]] },
    { c: 'Outside and wood', i: [['Exterior gloss', 'tin', ['White 750ml', 'White 2.5L', 'Black 750ml']], ['Wood stain', 'tin', ['Clear 750ml', 'Dark oak 2.5L', 'Teak 2.5L']], ['Fence paint', 'tin', ['Brown 5L', 'Green 5L', 'Grey 5L']], ['Varnish', 'tin', ['Clear satin 750ml', 'Clear gloss 750ml', 'Floor 2.5L']], ['Wood preserver', 'tin', ['Clear 2.5L']], ['Floor paint', 'tin', ['Grey 2.5L']]] },
    { c: 'Tools and sundries', i: [['Filling knife', 'each', ['2"', '4"']], ['Scraper', 'each', ['Stripping knife 3"']], ['Caulk gun', 'each', ['Standard']], ['Wallpaper steamer', 'each', ['Hire per day', 'Buy']], ['White spirit', 'each', ['1L', '2L']], ['Brush cleaner', 'each', ['1L']], ['Coving', 'length', ['Polystyrene 2m', 'Plaster 3m']], ['Coving adhesive', 'tube', ['310ml']]] },
  ],
  calcs: ['paint', 'wallpaper', 'woodwork', 'masonry'],
}

// ---------------- Tiler ----------------
const tiler = {
  id: 'tiler', trade: 'Tiler', appName: 'Tiler', defaultName: 'My Tiling', prefix: 'tl_', idb: 'tl',
  theme: { k: 'tile', l: 'Teal & mustard', main: '#16707a', accent: '#f2c14e' },
  glyph: 'grid', pattern: 'grid',
  folderIdeas: 'e.g. Bathroom walls, Kitchen splashback, Floor',
  merchants: merchants(['screwfix', 'toolstation', 'wickes', 'bq', 'google']),
  catalogue: [
    { c: 'Tiles', i: [['Wall tile', 'm²', ['Ceramic 250×400', 'Ceramic 300×600', 'Metro 100×200', 'Porcelain 300×600']], ['Floor tile', 'm²', ['Porcelain 600×600', 'Porcelain 300×600', 'Wood effect 200×1200', 'Ceramic 330×330']], ['Mosaic sheet', 'each', ['300×300'], [1, 5, 10, 20]]] },
    { c: 'Adhesive and grout', i: [['Tile adhesive', 'bag', ['Rapid set flexible 20kg', 'Standard set 20kg', 'Ready mixed 15kg']], ['Grout', 'bag', ['White 3kg', 'Grey 3kg', 'Anthracite 3kg', 'Epoxy 5kg']], ['Levelling compound', 'bag', ['20kg']], ['Primer', 'each', ['SBR 5L', 'Acrylic 2.5L']]] },
    { c: 'Boards and tanking', i: [['Tile backer board', 'sheet', ['6mm 1200×600', '10mm 1200×600', '20mm 1200×600']], ['Tanking kit', 'each', ['Shower 4m²', 'Wet room 10m²']], ['Uncoupling mat', 'm²', ['3mm']], ['Board washers', 'pack', ['Stainless 100']]] },
    { c: 'Trims and spacers', i: [['Tile trim', 'length', ['Chrome 10mm 2.5m', 'Chrome 12mm 2.5m', 'White PVC 10mm', 'Brushed steel square 10mm']], ['Spacers', 'pack', ['2mm', '3mm', '5mm']], ['Levelling clips', 'pack', ['1-3mm 100']], ['Silicone', 'tube', ['White sanitary', 'Clear']]] },
  ],
  calcs: ['tiles', 'adhesive'],
}

// ---------------- Landscaper ----------------
const landscaper = {
  id: 'landscaper', trade: 'Landscaper', appName: 'Landscaper', defaultName: 'My Landscaping', prefix: 'ls_', idb: 'ls',
  theme: { k: 'garden', l: 'Leaf & earth', main: '#356b2a', accent: '#c48a3f' },
  glyph: 'leaf', pattern: 'leaves',
  folderIdeas: 'e.g. Patio, Fencing, Turf',
  merchants: merchants(['screwfix', 'toolstation', 'wickes', 'bq', 'google']),
  catalogue: [
    { c: 'Paving', i: [['Paving slab', 'm²', ['Indian sandstone', 'Porcelain 600×900', 'Concrete 450×450', 'Slate']], ['Block paving', 'm²', ['Charcoal', 'Brindle', 'Red']], ['Kerb', 'each', ['Edging 50×150×915', 'Bullnose 125×255']], ['Pointing compound', 'tin', ['Jointing 20kg']]] },
    { c: 'Aggregates', i: [['MOT type 1', 'tonne', ['Bulk bag'], [0.5, 1, 2, 4, 8]], ['Sharp sand', 'tonne', ['Bulk bag']], ['Ballast', 'tonne', ['Bulk bag']], ['Decorative gravel', 'tonne', ['20mm', 'Slate chippings']], ['Topsoil', 'tonne', ['Screened']], ['Cement', 'bag', ['25kg']]] },
    { c: 'Fencing', i: [['Fence panel', 'each', ['6×6 lap', '6×5 lap', '6×4 lap', '6×6 closeboard']], ['Fence post', 'each', ['Concrete 8ft', 'Timber 100×100 2.4m']], ['Gravel board', 'each', ['Concrete 6ft', 'Timber 6ft']], ['Postcrete', 'bag', ['20kg']], ['Featheredge board', 'length', ['150mm 1.8m']], ['Arris rail', 'length', ['3m']]] },
    { c: 'Turf and planting', i: [['Turf', 'm²', ['Standard', 'Premium']], ['Weed membrane', 'roll', ['1m × 10m', '2m × 25m']], ['Bark', 'bag', ['Bulk bag']], ['Compost', 'bag', ['60L']]] },
    { c: 'Decking and timber', i: [['Deck board', 'length', ['Grooved 3.6m', 'Composite 3.6m']], ['Joist', 'length', ['Treated 47×100 3.6m', 'Treated 47×150 4.8m']], ['Sleeper', 'each', ['Treated softwood', 'Oak']], ['Decking screws', 'box', ['4.5×60']]] },
  ],
  calcs: ['paving', 'fence', 'turf', 'concrete'],
}

// ---------------- Groundworker ----------------
const groundworker = {
  id: 'groundworker', trade: 'Groundworker', appName: 'Groundworker', defaultName: 'My Groundworks', prefix: 'gw_', idb: 'gw',
  theme: { k: 'ground', l: 'Clay & hi-vis', main: '#6b4f2a', accent: '#f5a524' },
  glyph: 'square', pattern: 'strata',
  folderIdeas: 'e.g. Footings, Drainage, Slab, Driveway',
  merchants: merchants(['screwfix', 'toolstation', 'wickes', 'bq', 'google']),
  catalogue: [
    { c: 'Aggregates', i: [['MOT type 1', 'tonne', ['Bulk bag', 'Loose load'], [0.85, 2, 5, 10, 20]], ['Type 3 clean stone', 'tonne', ['Bulk bag']], ['Ballast', 'tonne', ['Bulk bag', 'Loose load']], ['Sharp sand', 'tonne', ['Bulk bag']], ['Building sand', 'tonne', ['Bulk bag']], ['Pea gravel', 'tonne', ['10mm bulk bag']], ['Clean stone', 'tonne', ['20mm bulk bag', '40mm bulk bag']], ['Crusher run', 'tonne', ['Loose load']]] },
    { c: 'Concrete', i: [['Ready-mix concrete', 'm³', ['C20 footings', 'C25 foundations', 'C30 slab', 'C35 driveway'], [1, 2, 3, 5, 8]], ['Cement', 'bag', ['25kg']], ['Postcrete', 'bag', ['20kg']], ['Concrete pump', 'each', ['Line pump half day', 'Boom pump half day']]] },
    { c: 'Reinforcement and membranes', i: [['Mesh sheet', 'sheet', ['A142 4.8×2.4', 'A193 4.8×2.4', 'A252 4.8×2.4']], ['Rebar', 'length', ['T10 6m', 'T12 6m', 'T16 6m']], ['Mesh spacers', 'pack', ['50mm 100', '75mm 100']], ['DPM', 'roll', ['1200 gauge 4×25m']], ['Radon barrier', 'roll', ['4×25m']], ['Expansion joint', 'length', ['10mm 2.4m']], ['Shuttering ply', 'sheet', ['18mm 2.4×1.2']], ['Road pins', 'each', ['600mm', '900mm']]] },
    { c: 'Drainage', i: [['Underground pipe', 'length', ['110mm 3m', '110mm 6m', '160mm 3m']], ['Pipe bend', 'each', ['110mm 15°', '110mm 30°', '110mm 45°', '110mm 87.5°']], ['Pipe coupler', 'each', ['110mm']], ['Junction', 'each', ['110mm 45°']], ['Inspection chamber', 'each', ['320mm base', '450mm base']], ['Chamber riser', 'each', ['320mm', '450mm 150mm']], ['Chamber cover', 'each', ['320mm plastic', '450mm ductile']], ['Gully', 'each', ['Bottle gully', 'Yard gully']], ['Channel drain', 'length', ['1m domestic', '1m heavy duty']], ['Land drain', 'roll', ['80mm 25m', '80mm 50m']], ['Geotextile membrane', 'roll', ['4.5×100m', '1×50m']]] },
    { c: 'Ducting and services', i: [['Electric duct', 'roll', ['Black 50mm 50m', 'Black 110mm 6m length']], ['BT duct', 'length', ['Grey 54mm 6m']], ['Water pipe MDPE', 'roll', ['Blue 25mm 25m', 'Blue 25mm 50m']], ['Warning tape', 'roll', ['Electric', 'Water', 'Gas']], ['Stopcock chamber', 'each', ['Standard']]] },
    { c: 'Kerbs and paving', i: [['Road kerb', 'each', ['HB2 125×255×915', 'Dropper left', 'Dropper right', 'Drop kerb']], ['Edging kerb', 'each', ['50×150×915']], ['Block paving', 'm²', ['Charcoal 200×100', 'Brindle 200×100']], ['Kiln dried sand', 'bag', ['25kg']], ['Tarmac', 'tonne', ['6mm surface', '20mm base']]] },
    { c: 'Plant hire and muck away', i: [['Mini digger', 'each', ['1.5t per day', '3t per day', '1.5t per week']], ['Dumper', 'each', ['1t per day', '3t per day']], ['Wacker plate', 'each', ['Per day']], ['Trench rammer', 'each', ['Per day']], ['Skip', 'each', ['6 yard', '8 yard']], ['Grab lorry', 'each', ['Muck away load', 'Muck away + stone']], ['CAT and genny', 'each', ['Per day']]] },
  ],
  calcs: ['trench', 'slab', 'subbase', 'drainrun', 'concrete'],
}

// ---------------- Calculators ----------------
// Main inputs are the job's sizes. Inputs marked `adv` are the rules of thumb (bricks per m², waste, coverage...):
// they show under "Your figures", start at the usual figure, and can be changed to how you work.
// An input with def '' is optional: left blank, the calculator uses the usual figure for what you picked.
const W = (def = 5) => ({ k: 'waste', l: 'Extra for cuts and waste', unit: '%', def, adv: true })
const CALCS = {
  // Electrician
  cable: { t: 'Cable for a job', d: 'Add up your cable runs and a bit spare.', inputs: [{ k: 'runs', l: 'Number of runs', def: 6 }, { k: 'len', l: 'Average run length', unit: 'm', def: 12 }, { k: 'spare', l: 'Spare', unit: '%', def: 10, adv: true }, { k: 'drum', l: 'Drum size', unit: 'm', def: 100, adv: true }],
    out: v => { const m = up(v.runs * v.len * (1 + v.spare / 100)); return [{ l: 'Cable needed', v: m, unit: 'm', add: { name: 'Twin & earth cable', size: '2.5mm²', unit: 'm', qty: m } }, { l: `${v.drum}m drums`, v: up(m / v.drum), unit: '' }] } },
  voltdrop: { t: 'Volt drop check', d: 'A quick check only: always confirm with BS 7671.', inputs: [{ k: 'amps', l: 'Load current', unit: 'A', def: 20 }, { k: 'len', l: 'Cable length', unit: 'm', def: 25 }, { k: 'size', l: 'Cable size', unit: 'mm²', def: 2.5, options: [1, 1.5, 2.5, 4, 6, 10, 16] }, { k: 'limit', l: 'Limit', unit: '%', def: 5, options: [3, 5] }, { k: 'mv', l: 'mV/A/m for your cable (blank = usual twin & earth figure)', def: '', adv: true }, { k: 'volts', l: 'Supply voltage', unit: 'V', def: 230, adv: true }],
    out: v => { const mv = num0(v.mv) || { 1: 44, 1.5: 29, 2.5: 18, 4: 11, 6: 7.3, 10: 4.4, 16: 2.8 }[v.size] || 18; const vd = r2(mv * v.amps * v.len / 1000), pc = r1(vd / v.volts * 100); return [{ l: 'Volt drop', v: vd, unit: 'V' }, { l: `Of ${v.volts}V (using ${mv} mV/A/m)`, v: pc, unit: '%' }, { l: pc <= v.limit ? 'Within the limit' : 'Over the limit: go up a size', v: '', unit: '', good: pc <= v.limit }] } },
  firstfix: { t: 'First fix count', d: 'Back boxes, accessories and connectors for a room or a house.', inputs: [{ k: 'sockets', l: 'Double sockets', def: 8 }, { k: 'switches', l: 'Switches', def: 4 }, { k: 'lights', l: 'Downlights', def: 10 }, { k: 'wago', l: 'Wago connectors per light', def: 2, adv: true }],
    out: v => [{ l: '2 gang back boxes', v: v.sockets, unit: '', add: { name: 'Metal back box', size: '2 gang 35mm', unit: 'each', qty: v.sockets } }, { l: '1 gang back boxes', v: v.switches, unit: '', add: { name: 'Metal back box', size: '1 gang 25mm', unit: 'each', qty: v.switches } }, { l: 'Double sockets', v: v.sockets, unit: '', add: { name: 'Double socket', size: 'White', unit: 'each', qty: v.sockets } }, { l: 'Downlights', v: v.lights, unit: '', add: { name: 'LED downlight', size: 'Fire rated warm white', unit: 'each', qty: v.lights } }, { l: 'Wago connectors', v: up(v.lights * v.wago), unit: '' }] },
  // Plumber
  pipe: { t: 'Pipe for a job', d: 'Total pipe, lengths and clips.', inputs: [{ k: 'm', l: 'Total pipe run', unit: 'm', def: 30 }, { k: 'spare', l: 'Spare', unit: '%', def: 10, adv: true }, { k: 'len', l: 'Pipe length', unit: 'm', def: 3, adv: true }, { k: 'clip', l: 'Clip spacing', unit: 'm', def: 1.2, adv: true }],
    out: v => { const m = v.m * (1 + v.spare / 100), n = up(m / v.len); return [{ l: 'Pipe needed', v: r1(m), unit: 'm' }, { l: `${v.len}m lengths`, v: n, unit: '', add: { name: 'Copper pipe', size: `15mm ${v.len}m`, unit: 'length', qty: n } }, { l: 'Pipe clips', v: up(v.m / v.clip), unit: '' }] } },
  radiator: { t: 'Radiator size', d: 'A rough guide. Check with a proper heat loss calculation.', inputs: [{ k: 'l', l: 'Room length', unit: 'm', def: 4 }, { k: 'w', l: 'Room width', unit: 'm', def: 3.5 }, { k: 'h', l: 'Ceiling height', unit: 'm', def: 2.4 }, { k: 'f', l: 'Room', def: 'Living', options: ['Living', 'Bedroom', 'Kitchen', 'Bathroom'] }, { k: 'per', l: 'Watts per m³ (blank = usual figure for the room)', def: '', adv: true }],
    out: v => { const per = num0(v.per) || { Living: 50, Bedroom: 40, Kitchen: 40, Bathroom: 55 }[v.f] || 50; const w = up(v.l * v.w * v.h * per / 10) * 10; return [{ l: `Heat needed (at ${per} W/m³)`, v: w, unit: 'W' }, { l: 'About', v: Math.round(w * 3.412), unit: 'BTU' }] } },
  // Roofer
  roof: { t: 'Roof covering', d: 'Pitched roof. Tiles per m² and gauge are on the tile maker\'s sheet.', inputs: [{ k: 'len', l: 'Roof length (eaves)', unit: 'm', def: 10 }, { k: 'rafter', l: 'Rafter length (eaves to ridge)', unit: 'm', def: 4.5 }, { k: 'slopes', l: 'Slopes', def: 2, options: [1, 2] }, { k: 'per', l: 'Tiles per m²', def: 10, adv: true }, { k: 'gauge', l: 'Batten gauge', unit: 'mm', def: 345, adv: true }, W(5), { k: 'bspare', l: 'Extra batten', unit: '%', def: 10, adv: true }, { k: 'roll', l: 'Membrane roll covers', unit: 'm²', def: 50, adv: true }, { k: 'lap', l: 'Membrane laps', unit: '%', def: 15, adv: true }, { k: 'ridge', l: 'Ridge tile length', unit: 'mm', def: 450, adv: true }],
    out: v => { const a = v.len * v.rafter * v.slopes, tiles = up(a * v.per * (1 + v.waste / 100)), bat = up(a / (v.gauge / 1000) * (1 + v.bspare / 100)), mem = up(a * (1 + v.lap / 100) / v.roll), rid = up(v.len / (v.ridge / 1000)); return [{ l: 'Roof area', v: r1(a), unit: 'm²' }, { l: 'Tiles', v: tiles, unit: '', add: { name: 'Concrete interlocking tile', size: 'Marley Modern', unit: 'each', qty: tiles } }, { l: 'Batten', v: bat, unit: 'm' }, { l: '4.8m battens', v: up(bat / 4.8), unit: '', add: { name: 'Treated batten', size: '25×50 4.8m', unit: 'length', qty: up(bat / 4.8) } }, { l: 'Membrane rolls', v: mem, unit: '', add: { name: 'Breathable membrane', size: '1m × 50m', unit: 'roll', qty: mem } }, { l: 'Ridge tiles', v: rid, unit: '', add: { name: 'Ridge tile', size: 'Half round', unit: 'each', qty: rid } }] } },
  gutter: { t: 'Guttering', d: 'Gutter lengths, unions, brackets and downpipes.', inputs: [{ k: 'm', l: 'Gutter run', unit: 'm', def: 20 }, { k: 'down', l: 'Downpipes', def: 2 }, { k: 'h', l: 'Downpipe height', unit: 'm', def: 5 }, { k: 'glen', l: 'Gutter length', unit: 'm', def: 4, adv: true }, { k: 'bra', l: 'Bracket spacing', unit: 'm', def: 0.9, adv: true }, { k: 'dlen', l: 'Downpipe length', unit: 'm', def: 2.5, adv: true }],
    out: v => { const g = up(v.m / v.glen), d = up(v.h / v.dlen) * v.down; return [{ l: `${v.glen}m gutter lengths`, v: g, unit: '', add: { name: 'Gutter', size: '112mm half round 4m', unit: 'length', qty: g } }, { l: 'Unions', v: Math.max(0, g - 1), unit: '' }, { l: 'Brackets', v: up(v.m / v.bra) + 1, unit: '' }, { l: `${v.dlen}m downpipes`, v: d, unit: '', add: { name: 'Downpipe', size: '68mm round 2.5m', unit: 'length', qty: d } }] } },
  // Bricklayer
  bricks: { t: 'Bricks and blocks', d: 'Set your own bricks and blocks per m² under Your figures.', inputs: [{ k: 'len', l: 'Wall length', unit: 'm', def: 6 }, { k: 'h', l: 'Wall height', unit: 'm', def: 2.4 }, { k: 'open', l: 'Doors and windows', unit: 'm²', def: 0 }, { k: 'skin', l: 'Wall', def: 'Brick', options: ['Brick', 'Block', 'Brick and block cavity'] }, { k: 'bpm', l: 'Bricks per m²', def: 60, adv: true }, { k: 'blpm', l: 'Blocks per m²', def: 10, adv: true }, W(5), { k: 'sand', l: 'Sand per 1,000 bricks', unit: 't', def: 1, adv: true }, { k: 'ties', l: 'Wall ties per m²', def: 2.5, adv: true }],
    out: v => { const a = Math.max(0, v.len * v.h - v.open), x = 1 + v.waste / 100, br = v.skin === 'Block' ? 0 : up(a * v.bpm * x), bl = v.skin === 'Brick' ? 0 : up(a * v.blpm * x); const rows = [{ l: 'Wall area', v: r1(a), unit: 'm²' }]; if (br) rows.push({ l: `Bricks (${v.bpm} a m²)`, v: br, unit: '', add: { name: 'Facing bricks', size: 'Red multi', unit: 'each', qty: br } }); if (bl) rows.push({ l: `Blocks (${v.blpm} a m²)`, v: bl, unit: '', add: { name: 'Dense block', size: '100mm 7N', unit: 'each', qty: bl } }); if (br) rows.push({ l: 'Building sand', v: r1(br / 1000 * v.sand), unit: 't' }); if (v.skin === 'Brick and block cavity') rows.push({ l: 'Wall ties', v: up(a * v.ties), unit: '' }); return rows } },
  pier: { t: 'Brick pier', d: 'Bricks in a square pier.', inputs: [{ k: 'h', l: 'Height', unit: 'm', def: 1 }, { k: 'size', l: 'Pier', def: '1½ brick (337mm)', options: ['1 brick (215mm)', '1½ brick (337mm)', '2 brick (440mm)'] }, { k: 'courses', l: 'Courses per metre', def: 13, adv: true }, { k: 'per', l: 'Bricks per course (blank = usual for the pier)', def: '', adv: true }, W(5)],
    out: v => { const per = num0(v.per) || { '1 brick (215mm)': 2, '1½ brick (337mm)': 4.5, '2 brick (440mm)': 8 }[v.size] || 4.5; const n = up(v.h * v.courses * per * (1 + v.waste / 100)); return [{ l: `Bricks (${per} a course)`, v: n, unit: '', add: { name: 'Facing bricks', size: 'Red multi', unit: 'each', qty: n } }] } },
  concrete: { t: 'Concrete', d: 'Volume for a slab or footing, and materials for mixing by hand.', inputs: [{ k: 'l', l: 'Length', unit: 'm', def: 3 }, { k: 'w', l: 'Width', unit: 'm', def: 3 }, { k: 'd', l: 'Depth', unit: 'mm', def: 100 }, { k: 'ball', l: 'Ballast per m³', unit: 't', def: 2, adv: true }, { k: 'cem', l: 'Cement bags per m³', def: 12, adv: true }, { k: 'bulk', l: 'Bulk bag holds', unit: 't', def: 0.85, adv: true }],
    out: v => { const m3 = v.l * v.w * v.d / 1000; return [{ l: 'Concrete', v: r2(m3), unit: 'm³' }, { l: 'Ballast', v: r1(m3 * v.ball), unit: 't', add: { name: 'Ballast', size: 'Bulk bag', unit: 'bag', qty: up(m3 * v.ball / v.bulk) } }, { l: 'Cement 25kg bags', v: up(m3 * v.cem), unit: '', add: { name: 'Cement', size: '25kg', unit: 'bag', qty: up(m3 * v.cem) } }] } },
  // Plasterer
  boards: { t: 'Plasterboard', d: 'Sheets, screws and tape for an area.', inputs: [{ k: 'a', l: 'Area to board', unit: 'm²', def: 30 }, { k: 'sheet', l: 'Sheet size', unit: 'm²', def: 2.88, adv: true }, W(10), { k: 'screws', l: 'Screws per sheet', def: 30, adv: true }, { k: 'scrim', l: 'Scrim per m²', unit: 'm', def: 1.2, adv: true }],
    out: v => { const n = up(v.a / v.sheet * (1 + v.waste / 100)); return [{ l: 'Sheets', v: n, unit: '', add: { name: 'Plasterboard', size: '12.5mm 2.4×1.2', unit: 'sheet', qty: n } }, { l: 'Drywall screws', v: up(n * v.screws), unit: '' }, { l: 'Scrim tape', v: up(v.a * v.scrim), unit: 'm' }] } },
  skim: { t: 'Skim coat', d: 'Bags of finish plaster and PVA.', inputs: [{ k: 'a', l: 'Area to skim', unit: 'm²', def: 40 }, { k: 'cov', l: 'Coverage per 25kg bag', unit: 'm²', def: 10, adv: true }, W(5), { k: 'pva', l: 'PVA covers per litre', unit: 'm²', def: 8, adv: true }],
    out: v => { const n = up(v.a / v.cov * (1 + v.waste / 100)); return [{ l: 'Finish plaster bags', v: n, unit: '', add: { name: 'Multi-finish', size: '25kg', unit: 'bag', qty: n } }, { l: 'PVA', v: up(v.a / v.pva), unit: 'L' }] } },
  render: { t: 'Render', d: 'Bags of render for a wall.', inputs: [{ k: 'a', l: 'Wall area', unit: 'm²', def: 40 }, { k: 'cov', l: 'Coverage per bag', unit: 'm²', def: 1.5, adv: true }, W(5)],
    out: v => { const n = up(v.a / v.cov * (1 + v.waste / 100)); return [{ l: 'Render bags', v: n, unit: '', add: { name: 'Silicone render', size: '25kg white', unit: 'bag', qty: n } }] } },
  // Carpenter
  timber: { t: 'Timber lengths', d: 'How many lengths for a total run.', inputs: [{ k: 'm', l: 'Total timber run', unit: 'm', def: 40 }, { k: 'len', l: 'Length', unit: 'm', def: 3.6, options: [2.4, 3, 3.6, 4.2, 4.8] }, W(10)],
    out: v => { const n = up(v.m * (1 + v.waste / 100) / v.len); return [{ l: 'Lengths', v: n, unit: '', add: { name: 'C24 joist', size: `47×100 ${v.len}m`, unit: 'length', qty: n } }] } },
  joists: { t: 'Floor joists', d: 'Joists across a room at your centres, and flooring.', inputs: [{ k: 'room', l: 'Room length (across the joists)', unit: 'm', def: 4 }, { k: 'span', l: 'Joist span', unit: 'm', def: 3.6 }, { k: 'c', l: 'Centres', unit: 'mm', def: 400, options: [300, 400, 450, 600] }, { k: 'hang', l: 'Hangers per joist', def: 2, adv: true }, { k: 'sheet', l: 'Floor sheet size', unit: 'm²', def: 1.44, adv: true }, W(5)],
    out: v => { const n = up(v.room / (v.c / 1000)) + 1; return [{ l: 'Joists', v: n, unit: '', add: { name: 'C24 joist', size: '47×200 4.8m', unit: 'length', qty: n } }, { l: 'Joist hangers', v: up(n * v.hang), unit: '' }, { l: 'Floor area', v: r1(v.room * v.span), unit: 'm²' }, { l: 'Floor sheets', v: up(v.room * v.span / v.sheet * (1 + v.waste / 100)), unit: '' }] } },
  studwall: { t: 'Stud wall', d: 'Studs, plates, noggins and boards.', inputs: [{ k: 'len', l: 'Wall length', unit: 'm', def: 4 }, { k: 'h', l: 'Wall height', unit: 'm', def: 2.4 }, { k: 'c', l: 'Stud centres', unit: 'mm', def: 400, adv: true }, { k: 'tl', l: 'Timber length', unit: 'm', def: 2.4, adv: true }, { k: 'sheet', l: 'Board size', unit: 'm²', def: 2.88, adv: true }, W(10)],
    out: v => { const x = 1 + v.waste / 100, studs = up(v.len / (v.c / 1000)) + 1, plates = up(v.len * 2 * x / v.tl), nog = up(v.len * x / v.tl), boards = up(v.len * v.h * 2 / v.sheet * x); return [{ l: 'Studs', v: studs, unit: '', add: { name: 'CLS stud', size: '38×89 2.4m', unit: 'length', qty: studs + plates + nog } }, { l: 'Head and sole plates', v: plates, unit: 'lengths' }, { l: 'Noggins', v: nog, unit: 'lengths' }, { l: 'Plasterboard, both sides', v: boards, unit: 'sheets' }] } },
  // Decorator
  paint: { t: 'Paint', d: 'Walls and ceiling of a room.', inputs: [{ k: 'l', l: 'Room length', unit: 'm', def: 4 }, { k: 'w', l: 'Room width', unit: 'm', def: 3.5 }, { k: 'h', l: 'Wall height', unit: 'm', def: 2.4 }, { k: 'coats', l: 'Coats', def: 2, options: [1, 2, 3] }, { k: 'ceil', l: 'Ceiling too', def: 'Yes', options: ['Yes', 'No'] }, { k: 'cov', l: 'Coverage per litre', unit: 'm²', def: 12, adv: true }, { k: 'tin', l: 'Tin size', unit: 'L', def: 5, adv: true }],
    out: v => { const walls = 2 * (v.l + v.w) * v.h, ceil = v.ceil === 'Yes' ? v.l * v.w : 0, lw = r1(walls * v.coats / v.cov), lc = r1(ceil * v.coats / v.cov); const rows = [{ l: 'Wall area', v: r1(walls), unit: 'm²' }, { l: 'Wall paint', v: lw, unit: 'L', add: { name: 'Emulsion', size: 'Matt white 5L', unit: 'tin', qty: up(lw / v.tin) } }]; if (ceil) rows.push({ l: 'Ceiling paint', v: lc, unit: 'L', add: { name: 'Emulsion', size: 'Matt white 5L', unit: 'tin', qty: up(lc / v.tin) } }); rows.push({ l: `${v.tin}L tins in all`, v: up((lw + lc) / v.tin), unit: '' }); return rows } },
  wallpaper: { t: 'Wallpaper', d: 'Rolls for a room.', inputs: [{ k: 'per', l: 'Room perimeter', unit: 'm', def: 15 }, { k: 'h', l: 'Wall height', unit: 'm', def: 2.4 }, { k: 'roll', l: 'Roll covers', unit: 'm²', def: 5.3, adv: true }, { k: 'waste', l: 'Extra for pattern matching', unit: '%', def: 10, adv: true }],
    out: v => { const n = up(v.per * v.h / v.roll * (1 + v.waste / 100)); return [{ l: 'Rolls', v: n, unit: '', add: { name: 'Wallpaper', size: 'Standard 10m', unit: 'roll', qty: n } }] } },
  woodwork: { t: 'Woodwork', d: 'Gloss or satin for doors and skirting.', inputs: [{ k: 'doors', l: 'Doors (both sides)', def: 4 }, { k: 'skirt', l: 'Skirting and architrave', unit: 'm', def: 40 }, { k: 'coats', l: 'Coats', def: 2, adv: true }, { k: 'door', l: 'One side of a door', unit: 'm²', def: 1.8, adv: true }, { k: 'sh', l: 'Skirting height', unit: 'm', def: 0.15, adv: true }, { k: 'cov', l: 'Coverage per litre', unit: 'm²', def: 16, adv: true }],
    out: v => { const a = v.doors * 2 * v.door + v.skirt * v.sh, l = r1(a * v.coats / v.cov); return [{ l: 'Area', v: r1(a), unit: 'm²' }, { l: 'Paint', v: l, unit: 'L', add: { name: 'Satinwood', size: 'White 750ml', unit: 'tin', qty: up(l / 0.75) } }] } },
  masonry: { t: 'Outside walls', d: 'Masonry paint for the outside of a house.', inputs: [{ k: 'per', l: 'Distance round the house', unit: 'm', def: 36 }, { k: 'h', l: 'Wall height', unit: 'm', def: 5 }, { k: 'open', l: 'Doors and windows', unit: 'm²', def: 15 }, { k: 'coats', l: 'Coats', def: 2, options: [1, 2] }, { k: 'cov', l: 'Coverage per litre (smooth walls)', unit: 'm²', def: 10, adv: true }, { k: 'rough', l: 'Extra for rough or pebbledash walls', unit: '%', def: 0, adv: true }, { k: 'tin', l: 'Tin size', unit: 'L', def: 10, adv: true }],
    out: v => { const a = Math.max(0, v.per * v.h - v.open), l = r1(a * v.coats / v.cov * (1 + v.rough / 100)); return [{ l: 'Wall area', v: r1(a), unit: 'm²' }, { l: 'Masonry paint', v: l, unit: 'L', add: { name: 'Masonry paint', size: 'White 10L', unit: 'tin', qty: up(l / v.tin) } }, { l: `${v.tin}L tins`, v: up(l / v.tin), unit: '' }] } },
  // Groundworker
  trench: { t: 'Trench and footings', d: 'Muck to dig out, skips or grab loads, and concrete for the footing.', inputs: [{ k: 'l', l: 'Trench length', unit: 'm', def: 12 }, { k: 'w', l: 'Trench width', unit: 'mm', def: 600 }, { k: 'd', l: 'Trench depth', unit: 'mm', def: 1000 }, { k: 'conc', l: 'Concrete depth in the trench', unit: 'mm', def: 225 }, { k: 'bulk', l: 'Muck bulks up when dug by', unit: '%', def: 25, adv: true }, { k: 'skip', l: 'Skip or grab load holds', unit: 'm³', def: 6, adv: true }, { k: 'cw', l: 'Extra concrete for uneven digging', unit: '%', def: 10, adv: true }],
    out: v => { const dig = v.l * v.w / 1000 * v.d / 1000, spoil = dig * (1 + v.bulk / 100), c = r2(v.l * v.w / 1000 * v.conc / 1000 * (1 + v.cw / 100)); return [{ l: 'Dug out (in the ground)', v: r2(dig), unit: 'm³' }, { l: 'Muck to take away (bulked up)', v: r1(spoil), unit: 'm³' }, { l: `Skips or grab loads (${v.skip}m³)`, v: up(spoil / v.skip), unit: '', add: { name: 'Grab lorry', size: 'Muck away load', unit: 'each', qty: up(spoil / v.skip) } }, { l: 'Footing concrete', v: c, unit: 'm³', add: { name: 'Ready-mix concrete', size: 'C20 footings', unit: 'm³', qty: Math.ceil(c * 2) / 2 } }] } },
  slab: { t: 'Concrete slab', d: 'Concrete, mesh, DPM and sub-base for a slab or base.', inputs: [{ k: 'l', l: 'Length', unit: 'm', def: 6 }, { k: 'w', l: 'Width', unit: 'm', def: 4 }, { k: 'd', l: 'Slab thickness', unit: 'mm', def: 150 }, { k: 'base', l: 'Sub-base depth', unit: 'mm', def: 150 }, { k: 'cw', l: 'Extra concrete', unit: '%', def: 5, adv: true }, { k: 'mlap', l: 'Mesh laps', unit: '%', def: 15, adv: true }, { k: 'dlap', l: 'DPM laps', unit: '%', def: 15, adv: true }, { k: 'mot', l: 'MOT weight per m³', unit: 't', def: 2.1, adv: true }, { k: 'comp', l: 'Extra MOT for compaction', unit: '%', def: 10, adv: true }],
    out: v => { const a = v.l * v.w, c = r2(a * v.d / 1000 * (1 + v.cw / 100)), mesh = up(a * (1 + v.mlap / 100) / 11.52), dpm = up(a * (1 + v.dlap / 100) / 100), mot = r1(a * v.base / 1000 * v.mot * (1 + v.comp / 100)); return [{ l: 'Slab area', v: r1(a), unit: 'm²' }, { l: 'Concrete', v: c, unit: 'm³', add: { name: 'Ready-mix concrete', size: 'C30 slab', unit: 'm³', qty: Math.ceil(c * 2) / 2 } }, { l: 'Mesh sheets (4.8×2.4)', v: mesh, unit: '', add: { name: 'Mesh sheet', size: 'A142 4.8×2.4', unit: 'sheet', qty: mesh } }, { l: 'DPM rolls (4×25m)', v: dpm, unit: '', add: { name: 'DPM', size: '1200 gauge 4×25m', unit: 'roll', qty: dpm } }, { l: 'MOT type 1', v: mot, unit: 't', add: { name: 'MOT type 1', size: 'Loose load', unit: 'tonne', qty: mot } }] } },
  subbase: { t: 'Sub-base', d: 'MOT for a driveway, path or base.', inputs: [{ k: 'a', l: 'Area', unit: 'm²', def: 40 }, { k: 'd', l: 'Depth', unit: 'mm', def: 150 }, { k: 'mot', l: 'MOT weight per m³', unit: 't', def: 2.1, adv: true }, { k: 'comp', l: 'Extra for compaction', unit: '%', def: 10, adv: true }, { k: 'bag', l: 'Bulk bag holds', unit: 't', def: 0.85, adv: true }],
    out: v => { const t = r1(v.a * v.d / 1000 * v.mot * (1 + v.comp / 100)); return [{ l: 'MOT type 1', v: t, unit: 't', add: { name: 'MOT type 1', size: t >= 5 ? 'Loose load' : 'Bulk bag', unit: 'tonne', qty: t } }, { l: 'Or bulk bags', v: up(t / v.bag), unit: '' }, { l: 'Membrane under it', v: up(v.a), unit: 'm²' }] } },
  drainrun: { t: 'Drain run', d: 'Pipe, couplers, bends and pea gravel for a drain.', inputs: [{ k: 'm', l: 'Drain run', unit: 'm', def: 15 }, { k: 'bends', l: 'Bends', def: 2 }, { k: 'len', l: 'Pipe length', unit: 'm', def: 3, options: [3, 6] }, { k: 'gravel', l: 'Pea gravel per metre (bed and surround)', unit: 't', def: 0.15, adv: true }],
    out: v => { const n = up(v.m / v.len), g = r1(v.m * v.gravel); return [{ l: `${v.len}m lengths of 110mm pipe`, v: n, unit: '', add: { name: 'Underground pipe', size: `110mm ${v.len}m`, unit: 'length', qty: n } }, { l: 'Couplers', v: Math.max(0, n - 1), unit: '', add: { name: 'Pipe coupler', size: '110mm', unit: 'each', qty: Math.max(0, n - 1) } }, { l: 'Bends', v: v.bends, unit: '' }, { l: 'Pea gravel', v: g, unit: 't', add: { name: 'Pea gravel', size: '10mm bulk bag', unit: 'tonne', qty: g } }] } },
  // Tiler
  tiles: { t: 'Tiles', d: 'Tiles for an area.', inputs: [{ k: 'a', l: 'Area', unit: 'm²', def: 8 }, { k: 'tw', l: 'Tile width', unit: 'mm', def: 300 }, { k: 'tl', l: 'Tile length', unit: 'mm', def: 600 }, { k: 'lay', l: 'Pattern', def: 'Straight', options: ['Straight', 'Diagonal'] }, { k: 'waste', l: 'Extra for cuts % (blank = 10, or 15 diagonal)', def: '', adv: true }],
    out: v => { const x = 1 + (num0(v.waste) || (v.lay === 'Diagonal' ? 15 : 10)) / 100, n = up(v.a * x / (v.tw * v.tl / 1e6)); return [{ l: 'Tiles', v: n, unit: '' }, { l: 'Area to order', v: r1(v.a * x), unit: 'm²', add: { name: 'Wall tile', size: `Porcelain ${v.tw}×${v.tl}`, unit: 'm²', qty: r1(v.a * x) } }] } },
  adhesive: { t: 'Adhesive and grout', d: 'Check the coverage on the bag for your trowel.', inputs: [{ k: 'a', l: 'Area', unit: 'm²', def: 8 }, { k: 'cov', l: 'Adhesive coverage per bag', unit: 'm²', def: 4, adv: true }, { k: 'gcov', l: 'Grout coverage per bag', unit: 'm²', def: 5, adv: true }],
    out: v => { const ad = up(v.a / v.cov), gr = up(v.a / v.gcov); return [{ l: 'Adhesive bags', v: ad, unit: '', add: { name: 'Tile adhesive', size: 'Rapid set flexible 20kg', unit: 'bag', qty: ad } }, { l: 'Grout bags', v: gr, unit: '', add: { name: 'Grout', size: 'White 3kg', unit: 'bag', qty: gr } }] } },
  // Landscaper
  paving: { t: 'Patio', d: 'Slabs, sub-base and bedding.', inputs: [{ k: 'l', l: 'Length', unit: 'm', def: 5 }, { k: 'w', l: 'Width', unit: 'm', def: 4 }, W(5), { k: 'base', l: 'Sub-base depth', unit: 'mm', def: 100, adv: true }, { k: 'bed', l: 'Bed depth', unit: 'mm', def: 50, adv: true }, { k: 'mot', l: 'MOT weight per m³', unit: 't', def: 2.1, adv: true }, { k: 'sd', l: 'Sand weight per m³', unit: 't', def: 1.6, adv: true }, { k: 'mix', l: 'Sand to cement mix (parts sand)', def: 6, adv: true }],
    out: v => { const a = v.l * v.w, sand = a * v.bed / 1000 * v.sd; return [{ l: 'Paving to order', v: r1(a * (1 + v.waste / 100)), unit: 'm²', add: { name: 'Paving slab', size: 'Indian sandstone', unit: 'm²', qty: r1(a * (1 + v.waste / 100)) } }, { l: 'MOT type 1', v: r1(a * v.base / 1000 * v.mot), unit: 't', add: { name: 'MOT type 1', size: 'Bulk bag', unit: 'tonne', qty: r1(a * v.base / 1000 * v.mot) } }, { l: 'Sharp sand for the bed', v: r1(sand), unit: 't', add: { name: 'Sharp sand', size: 'Bulk bag', unit: 'tonne', qty: r1(sand) } }, { l: 'Cement 25kg bags', v: up(sand * 1000 / v.mix / 25), unit: '' }] } },
  fence: { t: 'Fence', d: 'Panels, posts and postcrete.', inputs: [{ k: 'm', l: 'Fence length', unit: 'm', def: 15 }, { k: 'pw', l: 'Panel width', unit: 'm', def: 1.83, adv: true }, { k: 'pc', l: 'Postcrete bags per post', def: 2, adv: true }],
    out: v => { const p = up(v.m / v.pw); return [{ l: 'Panels', v: p, unit: '', add: { name: 'Fence panel', size: '6×6 lap', unit: 'each', qty: p } }, { l: 'Posts', v: p + 1, unit: '', add: { name: 'Fence post', size: 'Concrete 8ft', unit: 'each', qty: p + 1 } }, { l: 'Gravel boards', v: p, unit: '' }, { l: 'Postcrete', v: up((p + 1) * v.pc), unit: 'bags', add: { name: 'Postcrete', size: '20kg', unit: 'bag', qty: up((p + 1) * v.pc) } }] } },
  turf: { t: 'Turf and topsoil', d: 'Turf and topsoil for a lawn.', inputs: [{ k: 'a', l: 'Lawn area', unit: 'm²', def: 40 }, { k: 'd', l: 'Topsoil depth', unit: 'mm', def: 100 }, W(5), { k: 'soil', l: 'Topsoil weight per m³', unit: 't', def: 1.3, adv: true }],
    out: v => [{ l: 'Turf', v: up(v.a * (1 + v.waste / 100)), unit: 'm²', add: { name: 'Turf', size: 'Standard', unit: 'm²', qty: up(v.a * (1 + v.waste / 100)) } }, { l: 'Topsoil', v: r1(v.a * v.d / 1000 * v.soil), unit: 't', add: { name: 'Topsoil', size: 'Screened', unit: 'tonne', qty: r1(v.a * v.d / 1000 * v.soil) } }] },
}

// What each trade is called inside the one app
const LABELS = { builder: 'General building', electrician: 'Electrics', plumber: 'Plumbing & heating', roofer: 'Roofing', bricklayer: 'Brickwork', plasterer: 'Plastering', carpenter: 'Carpentry & joinery', decorator: 'Decorating', tiler: 'Tiling', landscaper: 'Landscaping', groundworker: 'Groundworks' }
for (const t of [builder, electrician, plumber, roofer, bricklayer, plasterer, carpenter, decorator, tiler, landscaper, groundworker]) t.label = LABELS[t.id]
export const TRADES = { builder, electrician, plumber, roofer, bricklayer, plasterer, carpenter, decorator, tiler, landscaper, groundworker }
export const TRADE = TRADES[(typeof import.meta !== 'undefined' && import.meta.env?.VITE_TRADE) || 'builder'] || builder
export const P = TRADE.prefix
export const calcsFor = t => t.calcs.map(k => ({ k, ...CALCS[k] })).filter(c => c.t)
export const searchUrl = (m, q) => m[1] + encodeURIComponent(q)

// ---------------- Which trades you do, and the one you're working in now ----------------
// One app can cover any mix of trades (Settings → Your trades). The trade you're in sets the colours, the
// header pattern, the materials catalogue, the calculators and the shops. Saved on this phone.
export const TRADE_LIST = Object.values(TRADES)
const K_TRADES = P + 'trades', K_ACTIVE = P + 'trade'
const read = (k, d) => { try { const v = JSON.parse(localStorage.getItem(k)); return v ?? d } catch { return d } }
export function myTrades() {
  const ids = read(K_TRADES, [TRADE.id]).filter(id => TRADES[id])
  return (ids.length ? ids : [TRADE.id]).map(id => TRADES[id])
}
export function activeTrade() {
  const mine = myTrades(), id = read(K_ACTIVE, mine[0].id)
  return mine.find(t => t.id === id) || mine[0]
}
const changed = () => window.dispatchEvent(new Event('tradechange'))
export function setActiveTrade(id) { try { localStorage.setItem(K_ACTIVE, JSON.stringify(id)) } catch { } changed() }
export function setMyTrades(ids) {
  const keep = ids.filter(id => TRADES[id])
  try { localStorage.setItem(K_TRADES, JSON.stringify(keep.length ? keep : [TRADE.id])) } catch { }
  if (!keep.includes(activeTrade().id) && keep.length) setActiveTrade(keep[0]); else changed()
}
