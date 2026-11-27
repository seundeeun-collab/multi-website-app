import solc from 'solc';

export function compileSolidity(source, fileName = 'BettingEscrow.sol') {
  const input = {
    language: 'Solidity',
    sources: { [fileName]: { content: source } },
    settings: { outputSelection: { '*': { '*': ['abi', 'evm.bytecode.object'] } } },
  };
  const output = JSON.parse(solc.compile(JSON.stringify(input)));
  const diagnostics = output.errors || [];
  const errors = diagnostics.filter(item => item.severity === 'error');
  const warnings = diagnostics.filter(item => item.severity !== 'error');
  const contracts = output.contracts?.[fileName] || {};
  return { contracts, errors, warnings, formatted: diagnostics.map(item => item.formattedMessage).join('\n') };
}
