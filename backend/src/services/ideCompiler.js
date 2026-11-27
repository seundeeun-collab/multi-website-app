import solc from 'solc';

export function compileSolidity(source, fileName = 'BettingEscrow.sol') {
  const input = { language: 'Solidity', sources: { [fileName]: { content: source } }, settings: { outputSelection: { '*': { '*': ['abi', 'evm.bytecode.object'] } } } };
  const output = JSON.parse(solc.compile(JSON.stringify(input)));
  const messages = output.errors || [];
  const errors = messages.filter(item => item.severity === 'error');
  const warnings = messages.filter(item => item.severity !== 'error');
  const contracts = output.contracts?.[fileName] || {};
  const artifact = contracts.BettingEscrow;
  const contract = artifact ? { abi: artifact.abi, bytecode: artifact.evm.bytecode.object } : null;
  return { success: errors.length === 0, contract, contracts, errors, warnings, formatted: messages.map(item => item.formattedMessage).join('\n') };
}
