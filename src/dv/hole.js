'use strict';
/* Draft a sequence for an empty coverage bin. */
function draft(bin, cfg) {
  const top = (cfg && cfg.dut && cfg.dut.top) || 'dut';
  const stim = (bin && (bin.stimulus || (bin.suggestion && bin.suggestion.stimulus) || bin.cond || bin.desc)) || 'drive the missing condition';
  const id = (bin && bin.id) || 'BIN-HOLE';
  const seq = `hole_${String(id).replace(/\W/g, '_').toLowerCase()}`;
  const sv = `// Draft sequence for empty bin ${id}
// Condition: ${(bin && bin.cond) || ''}
// Stimulus hint: ${stim}
class ${seq} extends uvm_sequence #(${top}_seq_item);
  \`uvm_object_utils(${seq})
  function new(string name = "${seq}"); super.new(name); endfunction
  task body();
    ${top}_seq_item tr;
    tr = ${top}_seq_item::type_id::create("tr");
    start_item(tr);
    // TODO: drive the DUT so that ${stim}
    if (!tr.randomize()) \`uvm_error(get_type_name(), "randomize failed")
    finish_item(tr);
  endtask
endclass
`;
  const svtb = `// Draft SV stimulus for empty bin ${id}
// ${stim}
task automatic ${seq}();
  // TODO: ${stim}
endtask
`;
  return { id, seq, uvm: sv, sv: svtb, stimulus: stim };
}

function fromResults(res, binId) {
  const bin = ((res && res.bins) || []).find(b => b.id === binId || b.id.replace(/^BIN-/, '') === binId);
  if (!bin) throw new Error('bin not found: ' + binId);
  return draft(bin, { dut: { top: res.meta && res.meta.dut } });
}

module.exports = { draft, fromResults };
