// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

/// @notice Minimal EVM-native ETH escrow example for the browser IDE.
/// @dev This is not the TON betting pool. Review and audit before any deployment.
contract BettingEscrow {
    enum Outcome { Pending, Won, Lost, Void }

    struct Bet {
        address payable bettor;
        uint256 stake;
        uint256 totalReturn;
        Outcome outcome;
    }

    address public immutable owner;
    uint256 public nextBetId = 1;
    uint256 public totalLiability;
    mapping(uint256 => Bet) public bets;

    event ReserveFunded(address indexed funder, uint256 amount);
    event BetPlaced(uint256 indexed betId, address indexed bettor, uint256 stake, uint256 totalReturn);
    event BetSettled(uint256 indexed betId, Outcome outcome, uint256 paid);

    error Unauthorized();
    error InvalidBet();
    error UnfundedLiability();
    error AlreadySettled();
    error PayoutFailed();

    constructor() { owner = msg.sender; }

    modifier onlyOwner() { if (msg.sender != owner) revert Unauthorized(); _; }

    receive() external payable { emit ReserveFunded(msg.sender, msg.value); }

    function placeBet(uint256 totalReturn) external payable returns (uint256 betId) {
        if (msg.value == 0 || totalReturn < msg.value) revert InvalidBet();
        if (address(this).balance < totalLiability + totalReturn) revert UnfundedLiability();
        betId = nextBetId++;
        bets[betId] = Bet(payable(msg.sender), msg.value, totalReturn, Outcome.Pending);
        totalLiability += totalReturn;
        emit BetPlaced(betId, msg.sender, msg.value, totalReturn);
    }

    /// @notice Settlement transfers winnings/refunds directly to the bettor.
    /// @dev This EVM contract is separate from the app's TON escrow implementation.
    function settle(uint256 betId, Outcome outcome) external onlyOwner {
        if (outcome == Outcome.Pending) revert InvalidBet();
        Bet storage bet = bets[betId];
        if (bet.bettor == address(0)) revert InvalidBet();
        if (bet.outcome != Outcome.Pending) revert AlreadySettled();
        bet.outcome = outcome;
        totalLiability -= bet.totalReturn;

        uint256 paid = outcome == Outcome.Won ? bet.totalReturn : outcome == Outcome.Void ? bet.stake : 0;
        if (paid > 0) {
            (bool ok,) = bet.bettor.call{value: paid}("");
            if (!ok) revert PayoutFailed();
        }
        emit BetSettled(betId, outcome, paid);
    }
}
