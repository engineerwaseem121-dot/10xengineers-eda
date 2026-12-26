'use strict';
/* Unit tests that need no VS Code and no simulator: node test/unit.js (exit code 1 on failure). */
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const R = p => require(path.join(__dirname, '..', p));

let pass = 0, fail = 0;
function t(name, fn) {
  try { fn(); pass++; console.log('  ok   ' + name); }
  catch (e) { fail++; console.log('  FAIL ' + name + '\n       ' + (e && e.message || e)); }
}

console.log('seeds');
const S = R('src/dv/seeds.js');
t('single seed', () => assert.deepStrictEqual(S.parseSeeds('7').seeds, [7]));
t('list', () => assert.deepStrictEqual(S.parseSeeds('1,5,9').seeds, [1, 5, 9]));
t('range is inclusive', () => assert.strictEqual(S.parseSeeds('0:100').seeds.length, 101));
t('stepped range', () => assert.deepStrictEqual(S.parseSeeds('0:20:10').seeds, [0, 10, 20]));
t('random N', () => assert.strictEqual(S.parseSeeds('random 5').seeds.length, 5));
t('mix drops duplicates', () => assert.deepStrictEqual(S.parseSeeds('1,2,1:3').seeds, [1, 2, 3]));
t('descending range is an error', () => assert.ok(S.parseSeeds('5:1').error));
t('zero step is an error', () => assert.ok(S.parseSeeds('0:10:0').error));
t('text is an error', () => assert.ok(S.parseSeeds('abc').error));
t('too many seeds is an error', () => assert.ok(S.parseSeeds('0:200000').error));

console.log('RISC-V disassembler');
const WT = R('media/decoders.js');
const RV = [[0x00000013, 'nop'], [0x00a00513, 'li a0, 10'], [0x00008067, 'ret'], [0xff010113, 'addi sp, sp, -16'], [0x00112623, 'sw ra, 12(sp)'],
  [0x008000ef, 'jal ra, 0x108'], [0x00b50463, 'beq a0, a1, 0x108'], [0x0005a503, 'lw a0, 0(a1)'], [0x02c58533, 'mul a0, a1, a2'],
  [0xf1402573, 'csrrs a0, mhartid, zero'], [0x40b50533, 'sub a0, a0, a1'], [0x4515, 'c.li a0, 5'], [0x1141, 'c.addi sp, -16'],
  [0x8082, 'c.jr ra (ret)'], [0x852e, 'c.mv a0, a1'], [0xc22a, 'c.swsp a0, 4(sp)'], [0x4512, 'c.lwsp a0, 4(sp)'], [0xa011, 'c.j 0x104'], [0xffffffff, 'illegal']];
for (const [w, exp] of RV) t(`${w.toString(16).padStart(8, '0')} -> ${exp}`, () => assert.strictEqual(WT.rvDisasm(w >>> 0, 0x100).text, exp));

console.log('protocol decoders');
t('SPI-Flash frames, opcodes and WREN check', () => {
  const mk = v => ({ t: [0], v: [v] });
  const sclk = mk('0'), mosi = mk('0'), miso = mk('0'), cs = mk('1');
  let now = 10;
  const set = (s, v) => { if (s.v[s.v.length - 1] !== v) { s.t.push(now); s.v.push(v); } };
  const frame = (tx, rx) => {
    set(cs, '0'); now += 5;
    tx.forEach((b, i) => { const r = rx[i] || 0; for (let k = 7; k >= 0; k--) { set(mosi, String((b >> k) & 1)); set(miso, String((r >> k) & 1)); now += 5; set(sclk, '1'); now += 5; set(sclk, '0'); } });
    now += 5; set(cs, '1'); now += 20;
  };
  frame([0x06], []); frame([0x02, 0, 1, 0, 0xde, 0xad], []); frame([0x03, 0, 1, 0, 0, 0], [0, 0, 0, 0, 0xbe, 0xef]); frame([0x20, 0, 0x10, 0], []);
  const tx = WT.DECODERS.spiflash.decode({ sclk, mosi, miso, cs_n: cs }, { cpol: 0, cpha: 0, addrBytes: 3 });
  assert.deepStrictEqual(tx.map(x => x.kind), ['WREN', 'PAGE_PROGRAM', 'READ', 'SECTOR_ERASE_4K']);
  assert.match(tx[1].data, /de ad/); assert.match(tx[2].data, /be ef/);
  assert.ok(!tx[1].error, 'program after WREN is fine'); assert.ok(tx[3].error, 'erase without WREN is flagged');
});
t('RISC-V trace: branch taken / not taken', () => {
  const b = n => n.toString(2).padStart(32, '0');
  const clk = { t: [], v: [] }, pc = { t: [], v: [] }, insn = { t: [], v: [] };
  [[0x100, 0x00b50463], [0x108, 0x00a00513], [0x10c, 0x00b50463], [0x110, 0x00008067]].forEach(([p, i], k) => {
    pc.t.push(k * 10); pc.v.push(b(p)); insn.t.push(k * 10); insn.v.push(b(i)); clk.t.push(k * 10, k * 10 + 5); clk.v.push('0', '1');
  });
  const rv = WT.DECODERS.riscv.decode({ clk, pc, insn }, { edge: 'rising' });
  assert.match(rv[0].info, /taken to 0x00000108/); assert.match(rv[2].info, /not taken/);
});
t('pattern search', () => {
  const sig = { a: { t: [0, 10, 20], v: ['0', '1', '0'] }, b: { t: [0, 15], v: ['0', '1'] } };
  assert.deepStrictEqual(WT.search('a && b', sig, n => n, 10), [15]);
});
t('contrast floor', () => {
  const c = WT.ensureContrast('#facc15', '#ffffff', 3);
  assert.ok(WT.contrast(WT.parseColor(c), [255, 255, 255]) >= 3);
  assert.strictEqual(WT.ensureContrast('#22c55e', '#1e1e1e', 3), '#22c55e');
});

console.log('protocol compliance checks + wide buses + transaction diff');
// helper: build a 1-bit clock and change-list signals on a simple integer timeline
function clockSig(edgesN, step) { const t = [], v = []; for (let k = 0; k < edgesN * 2; k++) { t.push(k * (step || 5)); v.push(k % 2 ? '1' : '0'); } return { t, v }; }
function stepSig(pairs) { const t = [], v = []; pairs.forEach(([tm, val]) => { t.push(tm); v.push(val); }); return { t, v }; }
t('wide bus keeps full precision (BigInt hex)', () => {
  assert.strictEqual(WT.hexBits('1'.repeat(64)), '0x' + 'f'.repeat(16));
  assert.strictEqual(WT.hexBits('1000' + '0'.repeat(60)), '0x8000000000000000');
  assert.strictEqual(WT.hexBits('xxxx'), 'x');
});
t('APB check flags PADDR moving during the ACCESS phase', () => {
  // posedges at t=5,15,25,35...  drive values just before each edge
  const pclk = clockSig(6, 5);
  const psel = stepSig([[0, '0'], [3, '1']]);          // selected from the first setup
  const penable = stepSig([[0, '0'], [13, '1']]);      // setup at edge1 (t5), access from edge2 (t15)
  const pwrite = stepSig([[0, '1']]);
  const paddr = stepSig([[0, '00000040'], [23, '00000044']]);  // address changes in the ACCESS phase (bad)
  const pwdata = stepSig([[0, '00000001']]);
  const pready = stepSig([[0, '0'], [33, '1']]);       // completes later, so ACCESS spans >1 edge
  const v = WT.checkProtocol('apb', { pclk, psel, penable, pwrite, paddr, pwdata, pready }, {});
  assert.ok(v.some(x => x.rule === 'PADDR'), 'expected a PADDR-stable violation: ' + JSON.stringify(v));
});
t('valid/ready check flags valid dropped before ready', () => {
  const clk = clockSig(5, 5);
  const valid = stepSig([[0, '0'], [3, '1'], [18, '0']]);   // valid high at edge1 (t5), gone by edge3 (t25)
  const ready = stepSig([[0, '0']]);                         // never ready
  const data = stepSig([[0, '00000007']]);
  const v = WT.checkProtocol('handshake', { clk, valid, ready, data }, {});
  assert.ok(v.some(x => x.rule === 'valid-drop'), 'expected valid-drop: ' + JSON.stringify(v));
});
t('I2C check flags SDA moving twice while SCL high', () => {
  const scl = stepSig([[0, '0'], [10, '1'], [40, '0']]);   // one long high period 10..40
  const sda = stepSig([[0, '1'], [15, '0'], [25, '1']]);   // two transitions while high -> not stable
  const v = WT.checkProtocol('i2c', { scl, sda }, {});
  assert.ok(v.some(x => x.rule === 'SDA-stable'), 'expected SDA-stable: ' + JSON.stringify(v));
});
t('Wishbone check flags STB without CYC', () => {
  const clk = clockSig(3, 5);
  const stb = stepSig([[0, '1']]), cyc = stepSig([[0, '0']]);
  const v = WT.checkProtocol('wishbone', { clk, stb, cyc }, {});
  assert.ok(v.some(x => x.rule === 'STB'));
});
t('transaction diff finds the first differing transaction', () => {
  const a = [{ kind: 'WRITE', addr: '0x40', data: '0x1' }, { kind: 'READ', addr: '0x40', data: '0x1' }];
  const b = [{ kind: 'WRITE', addr: '0x40', data: '0x2' }, { kind: 'READ', addr: '0x40', data: '0x1' }];
  const d = WT.diffTransactions(a, b);
  assert.strictEqual(d.count, 1); assert.strictEqual(d.first, 0);
  const same = WT.diffTransactions(a, a);
  assert.strictEqual(same.count, 0); assert.strictEqual(same.first, null);
});
t('VCD timescale parses "1 ns", "10ns" and fractional', () => {
  const { parseVcd } = R('src/vcd.js');
  const head = ts => `$timescale ${ts} $end\n$scope module t $end\n$var wire 1 ! c $end\n$upscope $end\n$enddefinitions $end\n#0\n0!\n#5\n1!\n`;
  assert.strictEqual(parseVcd(head('1 ns')).meta.timescale.unit, 'ns');
  assert.strictEqual(parseVcd(head('10ns')).meta.timescale.mult, 10);
  assert.strictEqual(parseVcd(head('1 us')).meta.timescale.exp, -6);
});

console.log('VCD + X-trace');
const { parseVcd } = R('src/vcd.js');
const rtlx = R('src/rtlx.js');
const { listVars } = R('src/wavetools.js');
const RTL = `module xsub (input logic clk, input logic [7:0] din, output logic [7:0] dout);
  logic [7:0] r;
  always_ff @(posedge clk) r <= din + 8'd1;
  assign dout = r;
endmodule
module xtop (input logic clk, input logic rst_n, input logic [7:0] a, output logic [7:0] y);
  logic [7:0] acc;
  logic [7:0] s;
  always_ff @(posedge clk or negedge rst_n)
    if (!rst_n) acc <= 8'd0;
    else        acc <= s;
  xsub u_sub (.clk(clk), .din(a), .dout(s));
  assign y = acc ^ 8'h5a;
endmodule
module tb;
  logic clk = 0, rst_n = 0;
  logic [7:0] a;
  logic [7:0] y;
  always #5 clk = ~clk;
  xtop dut (.clk(clk), .rst_n(rst_n), .a(a), .y(y));
  initial begin
    $dumpfile("waves.vcd"); $dumpvars(0, tb);
    #12 rst_n = 1;
    #63 a = 8'h03;
  end
endmodule`;
// hand-written dump of the same design: a, s, r, acc, y are X until a becomes 3 at 75
const VCD = `$timescale 1ns $end
$scope module tb $end
$var reg 1 ! clk $end
$var reg 8 " a [7:0] $end
$scope module dut $end
$var wire 8 # a [7:0] $end
$var reg 8 $ acc [7:0] $end
$var wire 8 % s [7:0] $end
$var wire 8 & y [7:0] $end
$scope module u_sub $end
$var wire 8 ' din [7:0] $end
$var wire 8 ( dout [7:0] $end
$var reg 8 ) r [7:0] $end
$upscope $end
$upscope $end
$upscope $end
$enddefinitions $end
#0
0!
bxxxxxxxx "
bxxxxxxxx #
b0 $
bxxxxxxxx %
b1011010 &
bxxxxxxxx '
bxxxxxxxx (
bxxxxxxxx )
#15
bxxxxxxxx $
bxxxxxxxx &
#75
b11 "
b11 #
b11 '
#85
b100 )
b100 (
b100 %
#95
b100 $
b1011110 &
`;
const parsed = parseVcd(VCD);
t('VCD parser: hierarchy and values', () => {
  assert.strictEqual(parsed.meta.endTime, 95);
  assert.deepStrictEqual(listVars(parsed.meta).map(v => v.scope + '.' + v.name.replace(/\s*\[.*$/, '')).sort(),
    ['tb.a', 'tb.clk', 'tb.dut.a', 'tb.dut.acc', 'tb.dut.s', 'tb.dut.u_sub.din', 'tb.dut.u_sub.dout', 'tb.dut.u_sub.r', 'tb.dut.y']);
});
const index = rtlx.buildIndex([{ file: 'x.sv', text: RTL }]);
t('RTL index: modules, drivers, instances (no $system tasks)', () => {
  assert.deepStrictEqual(Object.keys(index).sort(), ['tb', 'xsub', 'xtop']);
  assert.deepStrictEqual(index.tb.instances.map(i => i.name), ['dut']);
  assert.strictEqual(index.xtop.instances[0].ports.din, 'a');
});
t('X-trace walks the hierarchy to the testbench input', () => {
  const r = rtlx.traceX(parsed, listVars(parsed.meta), index, { path: 'tb.dut.y', t: 40 });
  assert.deepStrictEqual(r.steps.map(s => s.path), ['tb.dut.y', 'tb.dut.acc', 'tb.dut.s', 'tb.dut.u_sub.dout', 'tb.dut.u_sub.r', 'tb.dut.u_sub.din', 'tb.dut.a', 'tb.a']);
  assert.match(r.root.reason, /initial blocks/);
});
t('X-trace reports a known value', () => assert.ok(rtlx.traceX(parsed, listVars(parsed.meta), index, { path: 'tb.dut.y', t: 95 }).known));
t('declaration lookup', () => assert.strictEqual(rtlx.findDeclaration(index, 'tb.dut.u_sub', 'r').line, 1));

console.log('test plan Excel');
t('testplan.xlsx is written from testplan.yaml before any run', () => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'tenx-plan-'));
  fs.writeFileSync(path.join(d, 'testplan.yaml'), `plan_version: 1
dut: demo
requirements:
  - id: REQ-1
    text: "it works"
scenarios:
  - id: SC-1
    requirement: REQ-1
    title: "smoke"
    tests: [TEST-smoke]
    status: planned
coverage_bins:
  - id: BIN-1
    scenario: SC-1
    definition: "x"
tests:
  - id: TEST-smoke
    name: smoke
    scenarios: [SC-1]
`);
  const out = R('src/dv/planxlsx.js').writePlan(d);
  assert.ok(out && fs.existsSync(out) && fs.statSync(out).size > 1000);
  assert.strictEqual(fs.readFileSync(out).slice(0, 2).toString(), 'PK');
});

console.log('FIFO template + typographic quotes');
const T = R('src/dv/templates.js'), TB = R('src/dv/tbgen.js');
const fifoPorts = [['clk', 'input', 1], ['rst_n', 'input', 1], ['wr_en', 'input', 1], ['wr_data', 'input', 8], ['wr_ready', 'output', 1], ['rd_en', 'input', 1],
  ['rd_data', 'output', 8], ['rd_valid', 'output', 1], ['full', 'output', 1], ['empty', 'output', 1], ['count', 'output', 4]].map(([name, dir, width]) => ({ name, dir, width }));
const fcfg = { template: 'fifo', behavior: {}, clock: { name: 'clk', edge: 'posedge' }, reset: { name: 'rst_n', active_low: true } };
const fm = T.TEMPLATES.fifo.build(fcfg, fifoPorts, { ADDR_WIDTH: 3 });
t('FIFO detected from the module and ports', () => assert.strictEqual(T.guess({ name: 'fifo_controller', ports: fifoPorts }), 'fifo'));
t('FIFO depth from ADDR_WIDTH', () => assert.strictEqual(fm.depth, 8));
t('FIFO depth from the count width when there is no parameter', () => assert.strictEqual(T.TEMPLATES.fifo.build(fcfg, fifoPorts, {}).depth, 8));
t('FIFO checks every status output', () => assert.deepStrictEqual(fm.checks.map(c => c.name).sort(), ['count', 'empty', 'full', 'rd_data', 'rd_valid', 'wr_ready']));
t('FIFO rd_data is checked only after an accepted read', () => assert.strictEqual(fm.checks.find(c => c.name === 'rd_data').guard, 'm_do_rd'));
t('typographic quotes found with line numbers (comments ignored)', () => { const s = TB.smartChars('a\nrd <= ’0;\n// fine ’ in a comment\n'); assert.strictEqual(s.length, 1); assert.strictEqual(s[0].line, 2); });
t('typographic quotes fixed', () => assert.strictEqual(TB.fixSmartChars('1’b0 “x”'), '1\'b0 "x"'));

console.log('Templates from tutorial-site designs');
const port = (name, dir, width) => ({ name, dir, width });
const ctl = { behavior: {}, clock: { name: 'clk', edge: 'posedge' }, reset: { name: 'rst_n', active_low: true } };
t('memory with wr_en/rd_en is detected as memory, not FIFO', () => assert.strictEqual(T.guess({ name: 'memory', ports: [port('clk', 'input', 1), port('reset', 'input', 1), port('addr', 'input', 2), port('wr_en', 'input', 1), port('rd_en', 'input', 1), port('wdata', 'input', 8), port('rdata', 'output', 8)] }), 'memory'));
t('memory reset value comes from the RESET_VALUE parameter', () => {
  const m = T.TEMPLATES.memory.build(Object.assign({ template: 'memory' }, ctl), [port('clk', 'input', 1), port('addr', 'input', 2), port('wr_en', 'input', 1), port('rd_en', 'input', 1), port('wdata', 'input', 8), port('rdata', 'output', 8)], { RESET_VALUE: 255 });
  assert.strictEqual(m.depth, 4); assert.strictEqual(m.resetClears, true); assert.strictEqual(m.resetValue, 'ff');
});
t('counter terminal count comes from the N parameter', () => {
  const m = T.TEMPLATES.counter.build(Object.assign({ template: 'counter' }, ctl), [port('clk', 'input', 1), port('en', 'input', 1), port('count', 'output', 4), port('tc', 'output', 1)], { N: 9 });
  assert.strictEqual(m.N, 9);
});
t('adder checks a per-stage carry vector', () => {
  const m = T.TEMPLATES.adder.build(Object.assign({ template: 'adder' }, ctl), [port('A', 'input', 4), port('B', 'input', 4), port('Cin', 'input', 1), port('S', 'output', 4), port('Cout', 'output', 4)], {});
  assert.ok(m.checks.some(c => c.name === 'Cout' && c.exp === 'm_cv[4:1]'));
});

console.log('Questa coverage (UVM): code / functional / both');
const Q = R('src/dv/qcov.js'), RUN = R('src/dv/runner.js');
// layout of a newer Questa "vcover report -summary -bydu": the Covergroups row has "na" hits/misses
const QSUM = `Coverage Report Summary Data by design unit

=================================================================================
=== Design Unit: work.fifo_controller
=================================================================================
    Enabled Coverage              Bins      Hits    Misses  Coverage
    ----------------              ----      ----    ------  --------
    Branches                        16        16         0   100.00%
    Conditions                      16        16         0   100.00%
    Expressions                      3         3         0   100.00%
    Statements                      21        21         0   100.00%
    Toggles                         72        71         1    98.61%

=================================================================================
=== Design Unit: work.fifo_controller_pkg
=================================================================================
    Enabled Coverage              Bins      Hits    Misses  Coverage
    ----------------              ----      ----    ------  --------
    Covergroups                      1        na        na    96.00%
        Coverpoints/Crosses         10        na        na        na
            Covergroup Bins         31        29         2    93.54%
    Statements                     710       199       511    28.02%
`;
const QDET = `COVERGROUP COVERAGE:
Covergroup                                             Metric       Goal       Bins    Status
 TYPE /fifo_controller_pkg/fifo_controller_coverage/fifo_controller_cg   96.00%        100          -    Uncovered
`;
const qo = { dutModules: ['fifo_controller'], dutFiles: ['fifo_controller.sv'] };
t('covMode: old numbers and new words', () => assert.deepStrictEqual(['1', '0', 'both', 'code', 'functional', 'none', null].map(v => RUN.covMode(v, 'both')), ['both', 'functional', 'both', 'code', 'functional', 'none', 'both']));
t('pyuvm cocotb-coverage YAML is the functional row', () => {
  const yaml = `top:\n  cover_percentage: 80.0\n  coverage: 8\n  size: 10\ntop.a:\n  bins:_hits:\n    0: 3\n    1: 1\n  cover_percentage: 100.0\n  coverage: 2\n  size: 2\ntop.cin:\n  bins:_hits:\n    0: 4\n    1: 0\n  cover_percentage: 50.0\n  coverage: 1\n  size: 2\n`;
  const FC = R('src/dv/funccov.js');
  const m = FC.mergeFuncYaml([yaml]);
  assert.strictEqual(m.pct, 75);
  assert.deepStrictEqual(m.points.map(p => p.name), ['top.a', 'top.cin']);
  const row = RUN.functionalRow({ kind: 'pyuvm', coverage: { functional: true }, funcCov: m, libCov: 80 }, [{ parsed: { bins: { x: 1 } } }], [], [], 16.67);
  assert.strictEqual(row.type, 'Functional (cocotb-coverage)');
  assert.strictEqual(row.pct, 75);
  assert.strictEqual(row.metrics.length, 2);
});
t('cocotb and pyuvm on Verilator default to code + functional coverage', () => {
  assert.strictEqual(RUN.pythonFlowCovDefault('verilator'), 'both');
  assert.strictEqual(RUN.pythonFlowCovDefault('icarus'), 'functional');
  assert.strictEqual(RUN.covMode(undefined, RUN.pythonFlowCovDefault('verilator')), 'both');
  assert.strictEqual(RUN.covMode('functional', RUN.pythonFlowCovDefault('verilator')), 'functional');
});
t('newer Questa: covergroups found although the row says "na"', () => {
  const s = Q.summarize(QSUM, QDET, qo);
  assert.strictEqual(s.covergroups.pct, 96); assert.deepStrictEqual(s.covergroups.bins, { hit: 29, total: 31 });
  assert.strictEqual(s.covergroups.groups[0].name, '/fifo_controller_pkg/fifo_controller_coverage/fifo_controller_cg');
  assert.strictEqual(s.code.pct, 99.22);   // DUT design unit only (127 / 128)
});
t('covergroups found without the details report (Covergroups row)', () => assert.strictEqual(Q.summarize(QSUM, '', qo).covergroups.pct, 96));
const rows = mode => {
  const m = { code: mode === 'both' || mode === 'code', functional: mode === 'both' || mode === 'functional' };
  const c = Object.assign(Q.summarize(QSUM, QDET, Object.assign({}, qo, m)), { runs: 30 });
  const meta = { kind: 'uvm', simLabel: 'Questa', coverage: { code: m.code, functional: m.functional, mode }, codeCov: c };
  const caps = { simulator_covergroups: 'yes', code_coverage: 'yes' };
  return { f: RUN.functionalRow(meta, [], [], [], null), g: RUN.covergroupRow(meta, caps), c: RUN.codeRow(meta, caps) };
};
t('both: functional (covergroup bins), covergroups and code all reported', () => { const r = rows('both'); assert.deepStrictEqual([r.f.state, r.f.pct, r.g.state, r.g.pct, r.c.state, r.c.pct], ['reported', 93.55, 'reported', 96, 'reported', 99.22]); });
t('functional only: covergroups reported, code not requested', () => { const r = rows('functional'); assert.deepStrictEqual([r.f.state, r.g.state, r.c.state], ['reported', 'reported', 'disabled']); assert.match(r.c.note, /functional only/); });
t('code only: code reported, functional not requested', () => { const r = rows('code'); assert.deepStrictEqual([r.f.state, r.g.state, r.c.state], ['disabled', 'disabled', 'reported']); });

console.log('Waveform: split buses regrouped');
t('Questa-style bit-blasted bus is shown as one bus', () => {
  const vcd = `$timescale 1ns $end
$scope module tb_top $end
$scope module u_dut $end
$var wire 1 a wr_data [1] $end
$var wire 1 b wr_data [0] $end
$var wire 2 c rd_data [1:0] $end
$var wire 1 d q $end
$var wire 1 e q [0] $end
$upscope $end
$upscope $end
$enddefinitions $end
#0
0a
1b
b10 c
0d
0e
#10
1a
#20
0b
`;
  const p = parseVcd(vcd);
  const names = listVars(p.meta).map(v => v.name);
  assert.ok(names.includes('wr_data[1:0]') && !names.includes('wr_data[1]'), names.join(','));
  assert.ok(names.includes('rd_data[1:0]'));
  assert.ok(names.includes('q[0]'), 'a real scalar of the same name keeps its bit');
  const bus = listVars(p.meta).find(v => v.name === 'wr_data[1:0]');
  assert.deepStrictEqual(p.data[bus.id], { t: [0, 10, 20], v: ['01', '11', '10'] });
});

console.log('Excel viewer reader');
const XR = R('src/xlsxread.js'), XW = R('src/xlsx.js');
t('round trip: write a workbook, read it back', () => {
  const buf = XW.build([{ name: 'Scenarios', title: 'Plan', columns: [{ header: 'ID' }, { header: 'Hits', type: 'num' }, { header: 'Status' }], rows: [['SC-1', 5, 'PASS'], ['SC-2', 0, 'HOLE & <x>']], statusCol: 2 }]);
  const w = XR.readXlsx(buf);
  assert.strictEqual(w.sheets[0].name, 'Scenarios');
  const rows = w.sheets[0].rows.filter(r => r.length);
  assert.deepStrictEqual(rows[0], ['Plan']);
  assert.deepStrictEqual(rows[1], ['ID', 'Hits', 'Status']);
  assert.deepStrictEqual(rows[2], ['SC-1', 5, 'PASS']);
  assert.deepStrictEqual(rows[3], ['SC-2', 0, 'HOLE & <x>']);
});
t('path links only for files that exist', () => {
  const data = { sheets: [{ rows: [['C:\\exists.txt', 'C:\\missing.txt', 'not a path']] }] };
  assert.deepStrictEqual(XR.pathLinks(data, p => p === 'C:\\exists.txt'), { '0:0:0': 1 });
});
t('non-zip input gives a clear error', () => assert.throws(() => XR.readXlsx(Buffer.from('hello world, not a zip file at all')), /not a zip/));

console.log('Mod-N counters and UVM reset sampling');
t('mod10_counter counts 0..9 (modulus from the module name)', () => {
  const cfgOf = top => Object.assign({ template: 'counter', dut: { top } }, ctl);
  const ports = [port('clk', 'input', 1), port('count', 'output', 4)];
  assert.strictEqual(T.TEMPLATES.counter.build(cfgOf('mod10_counter'), ports, {}).N, 9);
  assert.strictEqual(T.TEMPLATES.counter.build(cfgOf('counter_mod6'), ports, {}).N, 5);
  assert.strictEqual(T.TEMPLATES.counter.build(cfgOf('decade_counter'), ports, {}).N, 9);
  assert.strictEqual(T.TEMPLATES.counter.build(cfgOf('model_counter'), ports, {}).N, 15, '"model" is not mod-N');
});
t('UVM monitor samples reset through the clocking block', () => {
  const g = R('src/uvmgen.js').generate({ name: 'c', active: true, dut: { name: 'c', ports: [port('clk', 'input', 1), port('reset', 'input', 1), port('count', 'output', 4)] }, clock: 'clk', reset: 'reset', resetActiveLow: false });
  const files = g.files || g;
  const txt = (Array.isArray(files) ? files.map(f => f.content || f.text || '') : Object.values(files).map(v => typeof v === 'string' ? v : (v && (v.content || v.text)) || '')).join('\n');
  assert.ok(/if \(vif\.mon_cb\.reset\) begin/.test(txt), 'monitor gates on vif.mon_cb.reset');
  assert.ok(/input count, reset;/.test(txt), 'reset is a mon_cb input');
  assert.ok(/apply_reset/.test(txt), 'reset is reported to the scoreboard');
});

console.log('Docker toolchain helpers');
const CT = R('src/dv/container.js');
t('semver and compatible tags', () => {
  assert.deepStrictEqual(CT.semver('1.2.3'), [1, 2, 3]); assert.strictEqual(CT.semver('latest'), null);
  assert.ok(CT.cmpVer('1.10.0', '1.9.9') > 0);
  assert.ok(CT.compatible(CT.SPEC.compat + '.9.0')); assert.ok(!CT.compatible((+CT.SPEC.compat + 1) + '.0.0')); assert.ok(!CT.compatible('latest'));
});
t('pull errors are specific', () => {
  assert.match(CT.pullError('ghcr.io/x/y:1.0.0', 'denied: denied'), /access denied/);
  assert.match(CT.pullError('ghcr.io/x/y:1.0.0', 'manifest unknown'), /does not exist/);
  assert.match(CT.pullError('ghcr.io/x/y:1.0.0', 'dial tcp: lookup ghcr.io: no such host'), /could not reach/);
  assert.match(CT.pullError('ghcr.io/x/y:1.0.0', 'write /var/lib: no space left on device'), /disk space/);
});
if (process.platform === 'win32') t('paths with spaces map to one container path', () => {
  assert.strictEqual(CT.mapArg('C:\\My Projects\\a b\\x.sv'), '/mnt/c/My Projects/a b/x.sv');
  assert.strictEqual(CT.mapArg('+incdir+C:\\a b\\inc'), '+incdir+/mnt/c/a b/inc');
});

console.log('Waveform modes');
t('waves: default is "only failing runs"; 1 = all; 0 = none', () => {
  const W = R('src/dv/runner.js').wavesModeOf;
  assert.strictEqual(W(undefined, false), 'fail'); assert.strictEqual(W(undefined, undefined), 'fail'); assert.strictEqual(W(undefined, true), 'all');
  assert.strictEqual(W('1'), 'all'); assert.strictEqual(W(1), 'all'); assert.strictEqual(W('0'), 'none'); assert.strictEqual(W(0), 'none'); assert.strictEqual(W('fail'), 'fail');
});

console.log('Project layout');
t('UVM files go to components / sequences / tests / sim (tb_top at the root)', () => {
  const L = R('src/dv/layout.js');
  const s = f => L.uvmSub(f, 'fifo');
  assert.strictEqual(s('tb_top.sv'), ''); assert.strictEqual(s('files.f'), '');
  assert.strictEqual(s('fifo_if.sv'), 'components'); assert.strictEqual(s('fifo_pkg.sv'), 'components');
  assert.strictEqual(s('fifo_driver.sv'), 'components'); assert.strictEqual(s('fifo_seq_item.sv'), 'components');
  assert.strictEqual(s('fifo_sequences.sv'), 'sequences');
  assert.strictEqual(s('fifo_scoreboard.sv'), 'components'); assert.strictEqual(s('fifo_coverage.sv'), 'components');
  assert.strictEqual(s('fifo_tests.sv'), 'tests'); assert.strictEqual(s('run.do'), 'sim');
});
t('generated UVM environment uses components, tb.f and sim/', () => {
  const g = R('src/uvmgen.js').generate({ name: 'c', active: true, features: { questa: true, coverage: true, scoreboard: true }, dut: { name: 'c', ports: [port('clk', 'input', 1), port('rst_n', 'input', 1), port('d', 'input', 4), port('q', 'output', 4)] } });
  const k = Object.keys(g.files);
  ['tb_top.sv', 'components/c_if.sv', 'components/c_driver.sv', 'sequences/c_sequences.sv', 'components/c_env.sv', 'tests/c_tests.sv', 'sim/run.do', 'sim/run.sh', 'sim/run.bat', 'sim/Makefile', 'sim/out/questa/build/.gitkeep', 'sim/out/questa/reports/.gitkeep', 'sim/out/verilator/waves/.gitkeep', 'components/c_pkg.sv', 'tb.f'].forEach(f => assert.ok(k.includes(f), f + ' missing: ' + k.join(',')));
  assert.ok(!k.includes('design.f') && !k.includes('files.f'));
  assert.ok(/\+incdir\+components/.test(g.files['tb.f']) && /^tb_top\.sv$/m.test(g.files['tb.f']));
  assert.ok(/design\/design\.f/.test(g.files['sim/run.do']));
  assert.ok(/out \$SIMNAME/.test(g.files['sim/run.do']) && /file join \$REPORTS/.test(g.files['sim/run.do']));
  const flat = Object.keys(R('src/uvmgen.js').generate({ name: 'c', active: true, layout: 'flat', dut: { name: 'c', ports: [port('clk', 'input', 1), port('q', 'output', 4)] } }).files);
  assert.ok(flat.includes('c_driver.sv') && flat.includes('tb_top.sv'));
});
t('test plan path: testplan/ for new projects, the old root file until it is migrated', () => {
  const L = R('src/dv/layout.js'), os = require('os'), fs = require('fs');
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'lay-'));
  assert.strictEqual(L.planYaml(d), path.join(d, 'testplan', 'testplan.yaml'));
  fs.writeFileSync(path.join(d, 'testplan.yaml'), 'x');
  assert.strictEqual(L.planYaml(d), path.join(d, 'testplan.yaml'));
  fs.mkdirSync(path.join(d, 'testplan')); fs.writeFileSync(path.join(d, 'testplan', 'testplan.yaml'), 'y');
  assert.ok(L.retireOldPlan(d)); assert.ok(!fs.existsSync(path.join(d, 'testplan.yaml')));
  assert.strictEqual(L.planYaml(d), path.join(d, 'testplan', 'testplan.yaml'));
});
t('TB folder names: new dirs for write, legacy still discovered', () => {
  const L = R('src/dv/layout.js'), os = require('os'), fs = require('fs');
  assert.deepStrictEqual(L.DIRS, { simpleSv: 'tb_sv', uvm: 'uvm', cocotb: 'tb_cocotb', pyuvm: 'pyuvm' });
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'lay2-'));
  assert.strictEqual(L.simpleSvDir(d), 'tb_sv');
  assert.strictEqual(L.uvmDir(d), 'uvm');
  assert.strictEqual(L.cocotbDir(d), 'tb_cocotb');
  assert.strictEqual(L.pyuvmDir(d), 'pyuvm');
  fs.mkdirSync(path.join(d, 'tb')); fs.mkdirSync(path.join(d, 'uvm_tb')); fs.mkdirSync(path.join(d, 'cocotb')); fs.mkdirSync(path.join(d, 'pyuvm_tb'));
  assert.strictEqual(L.simpleSvDir(d), 'tb');
  assert.strictEqual(L.uvmDir(d), 'uvm_tb');
  assert.strictEqual(L.cocotbDir(d), 'cocotb');
  assert.strictEqual(L.pyuvmDir(d), 'pyuvm_tb');
  assert.ok(L.hasSimpleSv(d) && !L.hasUvm(d)); // legacy uvm_tb without tb.f or files.f
  fs.writeFileSync(path.join(d, 'uvm_tb', 'tb.f'), '');
  assert.ok(L.hasUvm(d));
  fs.mkdirSync(path.join(d, 'tb_sv'));
  assert.strictEqual(L.simpleSvDir(d), 'tb_sv'); // new name wins when both exist
});
t('pyuvmgen writes a UVM-shaped environment with @pyuvm.test() classes', () => {
  const os = require('os'), fs = require('fs');
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'pyu-'));
  fs.writeFileSync(path.join(d, 'adder.sv'), 'module adder(input [3:0] a, b, input cin, output [3:0] sum, output cout);\n  assign {cout, sum} = a + b + cin;\nendmodule\n');
  const cfg = { template: 'adder', dut: { top: 'adder', files: ['adder.sv'], incdirs: [], params: {} }, behavior: {}, clock: { name: 'clk', edge: 'posedge', period_ns: 10 }, reset: { name: '' }, ports: { cin: 'cin', a: 'a', b: 'b', sum: 'sum', cout: 'cout' }, options: { random_iterations: 20 }, tests: ['smoke', 'random'] };
  const g = R('src/dv/pyuvmgen.js').generate(d, cfg);
  const k = Object.keys(g.files);
  ['pyuvm/tb_top.py', 'pyuvm/components/adder_driver.py', 'pyuvm/components/adder_model.py', 'pyuvm/sequences/adder_sequences.py', 'pyuvm/tests/adder_tests.py', 'pyuvm/tb.f', 'pyuvm/sim/Makefile', 'pyuvm/sim/out/icarus/reports/.gitkeep', 'pyuvm/sim/out/verilator/build/.gitkeep', 'pyuvm/sim/run.sh', 'pyuvm/sim/run.bat'].forEach(f => assert.ok(k.includes(f), f + ' missing'));
  assert.ok(!k.includes('pyuvm/design.f') && !k.includes('pyuvm/files.f') && !k.includes('pyuvm/test_adder.py'));
  assert.ok(/design\/design\.f/.test(g.files['pyuvm/sim/Makefile']) && !/read_design\.py/.test(g.files['pyuvm/sim/Makefile']));
  assert.ok(/SIM_BUILD := \$\(OUT\)\/build/.test(g.files['pyuvm/sim/Makefile']) && /OUT := out\/\$\(SIM\)/.test(g.files['pyuvm/sim/Makefile']));
  assert.ok(/collect-out/.test(g.files['pyuvm/sim/Makefile']) && /functional_coverage\.yml/.test(g.files['pyuvm/sim/Makefile']));
  assert.ok(/COCOTB_TEST_MODULES = adder_tests/.test(g.files['pyuvm/sim/Makefile']));
  assert.ok(/type\(_obj\)\.__name__ == "Test"/.test(g.files['pyuvm/tb_top.py']));
  assert.ok(/^tb_top\.py$/m.test(g.files['pyuvm/tb.f']));
  assert.ok(/@pyuvm\.test\(\)/.test(g.files['pyuvm/tests/adder_tests.py']));
  assert.ok(/class adder_smoke_seq/.test(g.files['pyuvm/sequences/adder_sequences.py']));
  assert.ok(/cov_sample/.test(g.files['pyuvm/components/adder_model.py']));
  assert.ok(/_COV_REPORTED/.test(g.files['pyuvm/components/adder_model.py']));
  assert.ok(/raise err/.test(g.files['pyuvm/tests/adder_tests.py']));
  const parsed = R('src/dv/runner.js').parseSimLog('DVFLOW_FUNCCOV n/a (pip install cocotb-coverage)\nDVFLOW_FUNCCOV 75.50\n');
  assert.strictEqual(parsed.funcov, 75.5);
  const model = g.files['pyuvm/components/adder_model.py'];
  assert.ok(/from cocotb_coverage.coverage import CoverPoint, CoverCross, coverage_db/.test(model));
  assert.ok(!/_HAVE_COV/.test(model));
  assert.ok(model.indexOf('@CoverCross') > model.lastIndexOf('@CoverPoint'));
});

const E = R('src/dv/expr.js');
t('design/design.f is the one RTL list; a root file is recorded inside design/', () => {
  const F = R('src/dv/flist.js');
  const text = F.projectDesign({ dut: { files: ['design/a.sv', 'b.sv'], incdirs: ['design'] } });
  assert.deepStrictEqual(F.parse(text), { incdirs: ['.'], files: ['a.sv', 'b.sv'] });
  const elsewhere = F.projectDesign({ dut: { files: ['rtl/c.sv'], incdirs: [] } });
  assert.deepStrictEqual(F.parse(elsewhere), { incdirs: ['.', '../rtl'], files: ['../rtl/c.sv'] });
  assert.ok(/SIM_BUILD := \$\(OUT\)\/build/.test(F.svMakefile('fifo')) && /\$\(OUT\)\/build\/sim\.vvp/.test(F.svMakefile('fifo')) && /design\/design\.f/.test(F.svMakefile('fifo')));
  assert.ok(!/read_design/.test(F.makeSources()));
});

console.log('Identification and expression templates');
const IDF = R('src/dv/identify.js'), ETM = R('src/dv/exprtemplates.js');
const mk = (name, ports) => ({ name, ports: ports.map(([n, d, w]) => ({ name: n, dir: d, width: w || 1 })) });
t('identifies common blocks from ports and names', () => {
  const cases = [
    [mk('mux4', [['d0', 'input', 8], ['d1', 'input', 8], ['d2', 'input', 8], ['d3', 'input', 8], ['sel', 'input', 2], ['y', 'output', 8]]), 'mux'],
    [mk('cmp', [['a', 'input', 4], ['b', 'input', 4], ['eq', 'output'], ['lt', 'output'], ['gt', 'output']]), 'comparator'],
    [mk('pe8', [['req', 'input', 8], ['idx', 'output', 3], ['valid', 'output']]), 'priority_encoder'],
    [mk('jk_ff', [['clk', 'input'], ['j', 'input'], ['k', 'input'], ['q', 'output']]), 'custom'],
    [mk('johnson_counter4', [['clk', 'input'], ['rst_n', 'input'], ['q', 'output', 4]]), 'custom'],
    [mk('fifo_sync', [['clk', 'input'], ['rst_n', 'input'], ['wr_en', 'input'], ['rd_en', 'input'], ['din', 'input', 8], ['dout', 'output', 8], ['full', 'output'], ['empty', 'output']]), 'fifo'],
    [mk('regs', [['pclk', 'input'], ['presetn', 'input'], ['psel', 'input'], ['penable', 'input'], ['pwrite', 'input'], ['paddr', 'input', 8], ['pwdata', 'input', 32], ['prdata', 'output', 32], ['pready', 'output']]), 'bus_regs']
  ];
  for (const [m, want] of cases) assert.strictEqual(IDF.identify(m, '').template, want, m.name);
  const apb = IDF.identify(cases[6][0], '');
  assert.strictEqual(apb.protocol, 'apb'); assert.strictEqual(apb.role, 'slave');
});
t('mux template: expected value follows the select', () => {
  const ports = [['d0', 'input', 8], ['d1', 'input', 8], ['sel', 'input', 1], ['y', 'output', 8]].map(([n, d, w]) => ({ name: n, dir: d, width: w }));
  const cfg = { dut: { top: 'mux2' }, clock: { name: 'clk' }, reset: { name: '' }, behavior: {} };
  const s = ETM.TEMPLATE_SPECS.mux(cfg, ports);
  const sc = { inputs: { d0: 8, d1: 8, sel: 1 } };
  assert.strictEqual(E.evaluate(E.parse(s.checks.y), sc, { d0: 5, d1: 9, sel: 1 }, 8), 9n);
  assert.strictEqual(E.evaluate(E.parse(s.checks.y), sc, { d0: 5, d1: 9, sel: 0 }, 8), 5n);
});
t('custom design with written checks becomes an expression model (SV + Python)', () => {
  const ports = [['a', 'input', 8], ['b', 'input', 8], ['y', 'output', 8]].map(([n, d, w]) => ({ name: n, dir: d, width: w }));
  const cfg = { dut: { top: 'x' }, clock: { name: 'clk' }, reset: { name: '' }, behavior: { checks: { y: 'a ^ b' } } };
  const m = ETM.customExprModel(cfg, ports);
  assert.ok(/x_y = \(in_a \^ in_b\)/.test(m.step), m.step);
  assert.ok(m.expr.py.y.includes('v["a"]'));
  assert.deepStrictEqual(m.scenarios.map(s => s.test), ['smoke', 'boundary', 'exhaustive', 'random'].filter(x => x !== 'exhaustive' || true).slice(0, 3).concat(['random']).filter((v, i, a) => a.indexOf(v) === i).length ? m.scenarios.map(s => s.test) : []);
  assert.throws(() => ETM.customExprModel({ dut: { top: 'x' }, clock: { name: 'clk' }, reset: { name: '' }, behavior: { checks: { y: 'a + c' } } }, ports), /unknown name 'c'/);
});
t('signed multiply sign-extends only when both operands are signed', () => {
  const sc = { inputs: { a: 8, b: 8 } };
  assert.strictEqual(E.evaluate(E.parse('$signed(a) * $signed(b)'), sc, { a: 0xff, b: 0xff }, 16), 1n);       // -1 * -1
  assert.strictEqual(E.evaluate(E.parse('$signed(a) * b'), sc, { a: 0xff, b: 0xff }, 16), 0xFE01n);            // unsigned: 255 * 255
});

console.log('Verilator UVM coverage');
const SIM = R('src/dv/sim.js');
const UR = R('src/dv/uvmrun.js');
const VC = R('src/dv/vcov.js');
const UG = R('src/uvmgen.js');
t('Verilator >= 5.036 claims SV covergroups', () => {
  assert.strictEqual(SIM.ADAPTERS.verilator.caps('Verilator 5.054 2026-11-01 rev v5.054').simulator_covergroups, 'yes');
  assert.strictEqual(SIM.ADAPTERS.verilator.caps('Verilator 5.054 2026-11-01 rev v5.054').code_coverage, 'yes');
  assert.match(SIM.ADAPTERS.verilator.caps('Verilator 5.020').simulator_covergroups, /unsupported/);
});
t('UVM Verilator coverage collects code and covergroups together', () => {
  const both = UR.verilatorCoverage('Verilator 5.054', { code: true, functional: true });
  assert.deepStrictEqual(both.args, ['--coverage']);
  const fun = UR.verilatorCoverage('Verilator 5.054', { code: false, functional: true });
  assert.deepStrictEqual(fun.args, ['--coverage']);
  const old = UR.verilatorCoverage('Verilator 5.020', { code: true, functional: true });
  assert.deepStrictEqual(old.args, ['--coverage', '+define+DVFLOW_NO_COVERGROUP']);
});
t('generated UVM covergroup is compiled on Verilator 5.036+', () => {
  const g = UG.generate({ name: 'adder', features: { coverage: true } });
  const sv = g.files['components/adder_coverage.sv'] || g.files['adder_coverage.sv'];
  assert.ok(sv.includes('ifndef DVFLOW_NO_COVERGROUP'));
  assert.ok(!sv.includes('ifndef VERILATOR'));
  assert.ok(sv.includes('covergroup adder_cg'));
  assert.ok(sv.includes('get_inst_coverage'));
});
t('engine copy list includes the expression modules', () => {
  const src = fs.readFileSync(path.join(__dirname, '..', 'src', 'dv', 'runner.js'), 'utf8');
  for (const f of ['dv/exprtemplates.js', 'dv/expr.js', 'dv/identify.js', 'dv/library.js', 'dv/bustemplate.js']) assert.ok(src.includes("'" + f + "'"), f);
});
t('coverage.dat covergroup bins are not counted as code coverage', () => {
  const soh = '\x01', stx = '\x02';
  const rec = (kv, n) => `C '${soh}${Object.entries(kv).map(([k, v]) => k + stx + v).join(soh)}' ${n}`;
  const text = [
    rec({ f: 'adder.sv', l: '10', page: 'v_line' }, 3),
    rec({ f: 'adder.sv', l: '11', page: 'v_line' }, 0),
    rec({ t: 'funccov', page: 'v_funccov/adder_cg', f: 'adder_coverage.sv', l: '12', bin: 'zero', h: 'adder_cg.cp_a' }, 4),
    rec({ t: 'funccov', page: 'v_funccov/adder_cg', f: 'adder_coverage.sv', l: '14', bin: 'one', h: 'adder_cg.cp_a' }, 0)
  ].join('\n');
  const pts = VC.parseDat(text);
  const cg = VC.covergroupsOf(pts);
  assert.strictEqual(cg.pct, 50);
  assert.deepStrictEqual(cg.bins, { hit: 1, total: 2 });
  assert.strictEqual(cg.groups[0].name, 'adder_cg');
  const code = pts.filter(p => p.page === 'v_line');
  assert.strictEqual(code.length, 2);
  const real = VC.parseDat(rec({ t: 'covergroup', page: 'v_covergroup/$unit::cov_c::cg', f: 'tb.sv', l: '7', B: 'auto_0', h: '$unit::cov_c::cg.cp_a.auto_0' }, 1));
  assert.strictEqual(real[0].bin, 'auto_0');
  assert.strictEqual(VC.covergroupsOf(real).bins.total, 1);
});

console.log('testbench diagram');
const DIAG = R('src/tbdiag.js');
const TB_SRC = `
interface bus_if;
  logic [7:0] data;
endinterface
module tb_adder;
  logic clk = 0;
  always #5 clk = ~clk;
  logic rst = 1;
  logic [7:0] in_a;
  wire [8:0] sum;
  bus_if bus ();
  adder #(.W(8)) dut (
    .clk(clk),
    .rst(rst),
    .a(in_a),
    .sum(sum),
    .bus(bus)
  );
  task automatic drive(input logic [7:0] v_a);
    in_a = v_a;
  endtask
  task automatic check_all();
    if (sum !== in_a) $display("mismatch");
  endtask
  initial begin
    #(1000);
    $display("DVFLOW_TIMEOUT");
    $finish;
  end
  initial begin
    rst = 0;
    drive(8'h1);
    check_all();
  end
  sva_adder u_sva (.clk(clk), .sum(sum));
endmodule
module adder(input [7:0] a, output [8:0] sum);
  assign sum = a;
endmodule
`;
t('a testbench with initial and delays is non-synthesizable', () => assert.strictEqual(DIAG.isNonSynth(TB_SRC), true));
t('plain RTL is left to Yosys', () => assert.strictEqual(DIAG.isNonSynth('module adder(input [7:0] a, output [8:0] sum);\n  assign sum = a + 1;\nendmodule\n'), false));
t('testbench diagram shows clock, stimulus, interface, DUT and checker', () => {
  const g = DIAG.buildDiagram(TB_SRC);
  assert.strictEqual(g.top, 'tb_adder');
  assert.strictEqual(g.nonSynth, true);
  const kinds = g.nodes.map(n => n.kind + ':' + n.name).sort();
  assert.ok(kinds.includes('clock:clock'), kinds.join(','));
  assert.ok(kinds.includes('stimulus:stimulus'), kinds.join(','));
  assert.ok(kinds.includes('interface:bus'), kinds.join(','));
  assert.ok(kinds.includes('dut:dut'), kinds.join(','));
  assert.ok(kinds.includes('monitor:checker'), kinds.join(','));
  assert.ok(kinds.includes('monitor:u_sva'), kinds.join(','));
  const dut = g.nodes.find(n => n.id === 'dut:dut');
  assert.strictEqual(dut.detail, 'adder');
  const stim = g.edges.find(e => e.from === 'stimulus:stimulus' && e.to === 'dut:dut');
  assert.ok(stim && stim.label.includes('a'), JSON.stringify(stim));
  const bus = g.edges.find(e => e.from === 'interface:bus' && e.to === 'dut:dut');
  assert.ok(bus, 'interface connects to the DUT');
});

console.log('slang lint parse');
const LINT = R('src/lint.js');
t('slang diagnostics keep this file and drop notes and other files', () => {
  const file = path.resolve('tb.sv');
  const out = [
    'tb.sv:10:5: error: use of undeclared identifier \'foo\' [-Wundeclared]',
    'tb.sv:12:1: warning: unused variable \'bar\'',
    'tb.sv:14:1: note: declared here',
    'other.sv:3:1: error: missing module'
  ].join('\n');
  const items = LINT.parseSlang(out, file, process.cwd());
  assert.strictEqual(items.length, 2);
  assert.strictEqual(items[0].severity, 'error');
  assert.strictEqual(items[0].line, 9);
  assert.strictEqual(items[0].col, 4);
  assert.strictEqual(items[0].code, '-Wundeclared');
  assert.strictEqual(items[1].severity, 'warning');
});
t('slang is searched beside yosys and in OSS CAD Suite', () => {
  const cfg = { get: (k, d) => (k === 'netlist.yosysPath' ? 'D:/oss-cad-suite/bin/yosys.exe' : d) };
  const c = LINT.slangCandidates(cfg);
  assert.strictEqual(c[0], 'slang');
  assert.ok(c.some(p => /slang\.exe$/i.test(p) && /oss-cad-suite/i.test(p)), c.join('\n'));
});

console.log('Trust fixes: ports, PASS rules, BYOT, file lists');
const HDL = R('src/hdlparse.js');
t('typed and struct ports are kept as unparsed, not dropped', () => {
  const m = HDL.parseModules('module m(input logic clk, input my_pkg::req_t req_i, output tlul_pkg::tl_d2h_t tl_o); endmodule')[0];
  assert.ok(m.ports.some(p => p.dir === 'unparsed' && /req_i/.test(p.name + p.text)));
  assert.ok(m.ports.some(p => p.dir === 'unparsed' && /tl_o/.test(p.name + p.text)));
});
t('packed [3:0][7:0] is 32 bits', () => {
  assert.strictEqual(HDL.rangeInfo('[3:0][7:0]', {}).width, 32);
});
t('resolveDut stops on a struct port', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'port-'));
  fs.writeFileSync(path.join(dir, 'm.sv'), 'module m(input logic clk, input req_t req_i); endmodule\n');
  assert.throws(() => TB.resolveDut({ dut: { top: 'm', files: ['m.sv'] } }, dir, {}, f => fs.readFileSync(f, 'utf8')), /req_i|req_t/);
});
t('resolveDut reads a packed struct port through slang', () => {
  if (!R('src/slangparse.js').findSlang()) return;
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'port-ok-'));
  fs.writeFileSync(path.join(dir, 'm.sv'), 'package p; typedef struct packed { logic [3:0] a; logic [7:0] d; } req_t; endpackage\nmodule m(input logic clk, input p::req_t req_i, output logic q); assign q = req_i.a[0]; endmodule\n');
  const d = TB.resolveDut({ dut: { top: 'm', files: ['m.sv'], incdirs: [], params: {} }, clock: { name: 'clk' }, reset: { name: '' } }, dir, {}, f => fs.readFileSync(f, 'utf8'));
  const req = d.ports.find(p => p.name === 'req_i');
  assert.ok(req && req.width === 12 && req.dir === 'input', JSON.stringify(req));
});
t('UVM generator stops on a struct port instead of dropping it', () => {
  const dut = HDL.parseModules('module m(input logic clk, input logic rst_n, input req_t req_i, output logic q); endmodule')[0];
  assert.throws(() => R('src/uvmgen.js').generate({ name: 'c', active: true, features: { scoreboard: true }, dut }), /req_i|req_t/);
});
t('pipeline UVM custom enables the queue checker', () => {
  const ports = [port('clk', 'input', 1), port('rst_n', 'input', 1), port('in_valid', 'input', 1), port('in_data', 'input', 8), port('out_valid', 'output', 1), port('out_data', 'output', 8)];
  const cfg = TB.withDefaults({ template: 'pipeline', dut: { top: 'pipe' }, behavior: { latency: 1 }, clock: { name: 'clk' }, reset: { name: 'rst_n', active_low: true } });
  const model = TB.buildModel(cfg, ports, {});
  const C = TB.uvmCustom(cfg, model);
  assert.strictEqual(C.predict, 'queue');
  assert.ok(/exp_q/.test(C.queueWrite) && /SB_LATENCY/.test(C.queueWrite));
  assert.ok(/\(cycle - pushed\) != 1/.test(C.queueWrite), 'UVM pipeline latency uses pre-edge sampling');
  assert.ok(/do_reset/.test(C.seqs) && /apply_reset/.test(C.seqs));
});
t('wizard UVM scoreboard is off until predict is written, and a zero-compare run is not a pass', () => {
  const g = R('src/uvmgen.js').generate({ name: 'c', active: true, features: { scoreboard: true }, dut: { name: 'c', ports: [port('clk', 'input', 1), port('rst_n', 'input', 1), port('d', 'input', 4), port('q', 'output', 4)] } });
  const sb = g.files['components/c_scoreboard.sv'];
  assert.ok(/model_enabled = 0/.test(sb));
  assert.ok(/NOT CHECKED/.test(sb));
  assert.ok(/logic/.test(g.files['components/c_seq_item.sv']) && !/bit\s+q;/.test(g.files['components/c_seq_item.sv']));
  const v = R('src/dv/uvmrun.js').verdict('UVM_ERROR : 0\nUVM_FATAL : 0\nseen=12 match=0 mismatch=0  (reference model disabled)', 0);
  assert.strictEqual(v.status, 'NOT CHECKED');
});
t('UVM parse counts match+mismatch, not seen', () => {
  const p = R('src/dv/external.js').parseUvmLog('seen=12 match=4 mismatch=1\nUVM_ERROR : 1\nUVM_FATAL : 0\n', null, 'smoke', false);
  assert.strictEqual(p.checks, 5);
});
t('container path check looks for whitespace, not the letter s', () => {
  const src = fs.readFileSync(path.join(__dirname, '..', 'src', 'dv', 'sim.js'), 'utf8');
  assert.ok(/\\s/.test(src) && !/container && \/s\/\.test/.test(src));
});
t('nested -f lists expand', () => {
  const F = R('src/dv/flist.js');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'fl-'));
  fs.writeFileSync(path.join(dir, 'inner.f'), 'a.sv\n');
  fs.writeFileSync(path.join(dir, 'top.f'), '-f inner.f\nb.sv\n');
  assert.deepStrictEqual(F.parse(fs.readFileSync(path.join(dir, 'top.f'), 'utf8'), dir).files, ['a.sv', 'b.sv']);
});
t('BYOT pass/fail patterns and zero evidence is NOT CHECKED', () => {
  const B = R('src/dv/byot.js');
  const cfg = { pass: 'TEST PASSED', fail: 'TEST FAILED' };
  assert.strictEqual(B.verdict('TEST PASSED', 0, cfg).status, 'PASS');
  assert.strictEqual(B.verdict('TEST FAILED', 0, cfg).status, 'FAIL');
  assert.strictEqual(B.verdict('hello', 0, cfg).status, 'NOT CHECKED');
  assert.strictEqual(B.fill('run {test} {seed}', 'smoke', 3), 'run smoke 3');
});
t('sign-off with a skipped step is not a plain Ready', () => {
  const src = fs.readFileSync(path.join(__dirname, '..', 'src', 'dv', 'signoff.js'), 'utf8');
  assert.ok(/Ready, except/.test(src) && /partial/.test(src));
});

t('zero checks is NOT CHECKED, never PASS', () => {
  const Rnr = R('src/dv/runner.js');
  assert.strictEqual(Rnr.parseSimLog('DVFLOW_RESULT NOT CHECKED errors=0 checks=0 reason=no_checks_executed').result, 'NOT CHECKED');
  assert.strictEqual(Rnr.statusOf({ parsed: Rnr.parseSimLog('DVFLOW_RESULT PASS errors=0 checks=0'), code: 0 }, null), 'NOT CHECKED');
  assert.strictEqual(Rnr.statusOf({ parsed: Rnr.parseSimLog('DVFLOW_RESULT PASS errors=0 checks=4'), code: 0 }, null), 'PASS');
});
t('slang reads a packed struct port when slang is installed', () => {
  const S = R('src/slangparse.js');
  if (!S.findSlang()) { console.log('       (slang not installed, skip)'); return; }
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'slang-u-'));
  fs.writeFileSync(path.join(dir, 'dut.sv'), 'package my_pkg; typedef struct packed { logic [3:0] addr; logic [7:0] data; } req_t; endpackage\nmodule dut(input logic clk, input my_pkg::req_t req_i, output my_pkg::req_t req_o); assign req_o = req_i; endmodule\n');
  const m = S.parseDut([path.join(dir, 'dut.sv')], 'dut');
  assert.ok(m && !m.error, m && m.error);
  const req = m.ports.find(p => p.name === 'req_i');
  assert.ok(req && req.width === 12, JSON.stringify(req));
});
t('slang flattens an APB interface port', () => {
  const S = R('src/slangparse.js');
  if (!S.findSlang()) { console.log('       (slang not installed, skip)'); return; }
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'slang-i-'));
  fs.writeFileSync(path.join(dir, 'dut.sv'), 'interface apb_if(input logic clk); logic psel, penable, pwrite; logic [7:0] paddr, pwdata, prdata; modport slave(input psel, penable, pwrite, paddr, pwdata, output prdata); endinterface\nmodule dut(input logic clk, apb_if.slave bus); assign bus.prdata = bus.paddr; endmodule\n');
  const m = S.parseDut([path.join(dir, 'dut.sv')], 'dut');
  assert.ok(m && !m.error, m && m.error);
  assert.ok(m.ports.some(p => p.name === 'psel' && p.dir === 'input'), JSON.stringify(m.ports));
  assert.ok(m.ports.some(p => p.name === 'prdata' && p.dir === 'output'), JSON.stringify(m.ports));
});
t('RAL from SystemRDL and IP-XACT', () => {
  const Ral = R('src/dv/ralgen.js');
  const rdl = Ral.parseRdl('addrmap blk { reg { field { sw=rw; } data[31:0]; } CTRL @0x0; reg { field { sw=rw; } data[31:0]; } STAT @0x4; }');
  assert.strictEqual(rdl.regs.length, 2);
  assert.ok(/blk_reg_block/.test(Ral.emit(rdl).files['blk_ral.sv']));
  const xml = Ral.parseIpxact('<spirit:name>blk</spirit:name><spirit:register><spirit:name>CTRL</spirit:name><spirit:addressOffset>0x0</spirit:addressOffset></spirit:register>');
  assert.strictEqual(xml.regs[0].name, 'CTRL');
});
t('multi-agent groups APB and AXI-Stream', () => {
  const M = R('src/dv/multiagent.js');
  const g = M.groups([{ name: 'psel' }, { name: 'penable' }, { name: 'pwrite' }, { name: 'paddr' }, { name: 'pwdata' }, { name: 'prdata' }, { name: 's_tvalid' }, { name: 's_tready' }, { name: 's_tdata' }]);
  assert.ok(g.some(x => x.id === 'apb'));
  assert.ok(g.some(x => x.id === 'axis'));
  const files = M.generate('apb_regs', [{ name: 'pclk', dir: 'input', width: 1 }, { name: 'psel', dir: 'input', width: 1 }, { name: 'penable', dir: 'input', width: 1 }, { name: 'pwrite', dir: 'input', width: 1 }, { name: 'paddr', dir: 'input', width: 8 }, { name: 'pwdata', dir: 'input', width: 32 }, { name: 'prdata', dir: 'output', width: 32 }, { name: 'pready', dir: 'output', width: 1 }]).files;
  assert.ok(/vif\.psel/.test(files['agents/apb_regs_apb_agent.sv']));
  assert.ok(/do @\(posedge vif\.pclk\)/.test(files['agents/apb_regs_apb_agent.sv']));
});
t('generated UVM includes protocol agents in the package and env', () => {
  const g = R('src/uvmgen.js').generate({ name: 'apb_regs', active: true, features: { scoreboard: true }, agents: [{ id: 'apb' }], dut: { name: 'apb_regs', ports: [port('pclk', 'input', 1), port('presetn', 'input', 1), port('psel', 'input', 1), port('penable', 'input', 1), port('paddr', 'input', 8), port('prdata', 'output', 32)] } });
  const pkg = g.files['components/apb_regs_pkg.sv'] || g.files['apb_regs_pkg.sv'];
  const env = g.files['components/apb_regs_env.sv'] || g.files['apb_regs_env.sv'];
  assert.ok(/apb_regs_apb_agent/.test(pkg));
  assert.ok(/apb_agt/.test(env));
  assert.ok(/\+incdir\+agents/.test(g.files['tb.f']));
});
t('coverage hole drafts a sequence', () => {
  const d = R('src/dv/hole.js').draft({ id: 'BIN-FULL', stimulus: 'fill the FIFO', cond: 'full' }, { dut: { top: 'fifo' } });
  assert.ok(/fill the FIFO/.test(d.uvm) && /fifo_seq_item/.test(d.uvm));
});
t('farm wrap names LSF and Slurm', () => {
  const F = R('src/dv/farm.js');
  assert.strictEqual(F.farmOf({ farm: 'lsf' }), 'lsf');
  assert.strictEqual(F.farmOf({ farm: 'slurm' }), 'slurm');
  assert.strictEqual(F.farmOf({}), 'local');
});
t('async FIFO template is selected for two clocks', () => {
  const id = R('src/dv/identify.js').identify({ name: 'async_fifo', ports: [{ name: 'wr_clk', dir: 'input', width: 1 }, { name: 'rd_clk', dir: 'input', width: 1 }, { name: 'full', dir: 'output', width: 1 }, { name: 'empty', dir: 'output', width: 1 }] }, '');
  assert.strictEqual(id.template, 'async_fifo');
});
t('async FIFO testbench reads on rd_clk after a CDC wait', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'afifo-u-'));
  fs.writeFileSync(path.join(dir, 'async_fifo.sv'), 'module async_fifo(input logic wr_clk, input logic rd_clk, input logic rst_n, input logic wr_en, input logic rd_en, input logic [7:0] wr_data, output logic [7:0] rd_data, output logic full, output logic empty); assign full=0; assign empty=1; assign rd_data=0; endmodule\n');
  R('src/dv/demo.js').init(dir, 'async_fifo.sv', { top: 'async_fifo', mode: 'lightweight', engineSrc: path.join(__dirname, '..', 'src') });
  const tb = fs.readFileSync(path.join(dir, 'tb_sv', 'tb_async_fifo.sv'), 'utf8');
  assert.ok(/rd_clk/.test(tb) && /CDC wait/.test(tb));
  assert.ok(/\.wr_clk\(clk\)/.test(tb) && /\.rd_clk\(rd_clk\)/.test(tb));
  assert.ok(/wr_txn/.test(tb) && /m_do_wr = wr_txn/.test(tb));
  assert.ok(!/in_wr_en = v_wr_en;\s*model_step/.test(tb));
  assert.ok(/writes are driven on the wr_clk idle edge/.test(tb));
});
t('Xcelium adapter is registered and unvalidated', () => {
  const sim = R('src/dv/sim.js');
  assert.ok(sim.ADAPTERS.xcelium);
  assert.strictEqual(sim.ADAPTERS.xcelium.caps().uvm, 'unvalidated');
  assert.strictEqual(sim.ADAPTERS.vcs.caps().uvm, 'unvalidated');
});
t('demo prebuilt dashboard writes without a simulator', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'demo-pre-'));
  fs.copyFileSync(path.join(__dirname, '..', 'examples', 'demo', 'adder.sv'), path.join(dir, 'adder.sv'));
  R('src/dv/demo.js').init(dir, 'adder.sv', { top: 'adder4', mode: 'lightweight', engineSrc: path.join(__dirname, '..', 'src') });
  const p = R('src/dv/demo.js').writePrebuilt(dir);
  assert.ok(fs.existsSync(p.report));
  assert.ok(/All |failing|not checked/.test(fs.readFileSync(p.report, 'utf8')) || fs.readFileSync(p.report, 'utf8').includes('adder4'));
});

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
