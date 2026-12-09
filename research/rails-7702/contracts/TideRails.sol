// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

/// @title TideRails (research prototype)
/// @notice NOT AUDITED. Test networks only. Never point a mainnet account at this code.
/// The owner's EOA delegates to this code with EIP-7702. Storage lives in the EOA itself, in an ERC-7201 namespace,
/// so it cannot collide with another delegate's layout. Rules:
/// - only the EOA itself (a transaction from the owner key to its own address) can configure agents;
/// - an agent key can only call pay(); pay() checks the rails on chain and reverts with a named error when one says no,
///   so a refused payment is a failed transaction anyone can see on an explorer;
/// - the owner key keeps full control of the account: it can still send anything, and can revoke the delegation at any time.
contract TideRails {
    struct Agent {
        address token;      // the one ERC-20 this agent may pay with (address(0) = unknown agent)
        uint128 dailyLine;  // token units per UTC day
        uint128 perTx;      // token units per payment
        uint128 spent;      // spent on `day`
        uint64 day;         // UTC day number of `spent`
        bool paused;
        bool killed;
    }
    /// @custom:storage-location erc7201:tide.rails.v1
    struct Store {
        mapping(address => Agent) agents;
        mapping(address => mapping(address => bool)) allow;   // agent => recipient => allowed
        bool panic;                                           // "Stop all agents"
    }
    // keccak256(abi.encode(uint256(keccak256("tide.rails.v1")) - 1)) & ~bytes32(uint256(0xff))
    bytes32 private constant SLOT = 0x44e67d251cfc4e6ad395e7226d4ac901425193fae0c148f7762353e78adb9f00;

    error NotOwner();
    error UnknownAgent();
    error Killed();
    error Paused();
    error UnknownAddress(address to);
    error PerTxLimit(uint256 amount, uint256 limit);
    error LineReached(uint256 wouldSpend, uint256 line);
    error TransferFailed();
    error BadConfig();

    event AgentSet(address indexed agent, address token, uint256 dailyLine, uint256 perTx, uint256 allowed);
    event Paid(address indexed agent, address indexed to, uint256 amount, uint256 spentToday);
    event AgentPaused(address indexed agent, bool paused);
    event AgentKilled(address indexed agent);
    event Panic(bool on);

    modifier onlySelf() {
        if (msg.sender != address(this)) revert NotOwner();
        _;
    }

    function _s() private pure returns (Store storage s) {
        bytes32 slot = SLOT;
        assembly { s.slot := slot }
    }

    /// @notice Set (or replace) an agent's rails. Owner only (a call from the EOA to itself).
    function setAgent(address agent, address token, uint128 dailyLine, uint128 perTx, address[] calldata allowlist) external onlySelf {
        if (agent == address(0) || agent == address(this) || token == address(0) || dailyLine == 0 || perTx == 0 || perTx > dailyLine || allowlist.length > 50) revert BadConfig();
        Store storage s = _s();
        Agent storage a = s.agents[agent];
        if (a.killed) revert Killed();
        a.token = token; a.dailyLine = dailyLine; a.perTx = perTx; a.paused = false;
        for (uint256 i = 0; i < allowlist.length; i++) s.allow[agent][allowlist[i]] = true;
        emit AgentSet(agent, token, dailyLine, perTx, allowlist.length);
    }

    function setAllowed(address agent, address to, bool on) external onlySelf {
        _s().allow[agent][to] = on;
    }

    function setPaused(address agent, bool p) external onlySelf {
        Agent storage a = _s().agents[agent];
        if (a.token == address(0)) revert UnknownAgent();
        a.paused = p;
        emit AgentPaused(agent, p);
    }

    /// @notice Shut an agent down for good: it can never be set again.
    function kill(address agent) external onlySelf {
        Agent storage a = _s().agents[agent];
        a.killed = true;
        emit AgentKilled(agent);
    }

    /// @notice "Stop all agents" on chain: every pay() reverts until it is turned off.
    function setPanic(bool on) external onlySelf {
        _s().panic = on;
        emit Panic(on);
    }

    /// @notice The only thing an agent key can do. Order of checks mirrors the wallet's rails:
    /// switch (killed, paused, panic) -> chart (allow-list) -> buoy (per payment, daily line).
    function pay(address to, uint256 amount) external {
        Store storage s = _s();
        Agent storage a = s.agents[msg.sender];
        if (a.token == address(0)) revert UnknownAgent();
        if (a.killed) revert Killed();
        if (a.paused || s.panic) revert Paused();
        if (!s.allow[msg.sender][to]) revert UnknownAddress(to);
        if (amount > a.perTx) revert PerTxLimit(amount, a.perTx);
        uint64 today = uint64(block.timestamp / 1 days);
        uint256 spent = a.day == today ? a.spent : 0;
        if (spent + amount > a.dailyLine) revert LineReached(spent + amount, a.dailyLine);
        a.day = today;
        a.spent = uint128(spent + amount);                    // effects before the external call
        (bool ok, bytes memory r) = a.token.call(abi.encodeWithSelector(0xa9059cbb, to, amount));
        if (!ok || (r.length != 0 && !abi.decode(r, (bool)))) revert TransferFailed();
        emit Paid(msg.sender, to, amount, spent + amount);
    }

    function agentOf(address agent) external view returns (Agent memory a, bool panic) {
        Store storage s = _s();
        return (s.agents[agent], s.panic);
    }

    function isAllowed(address agent, address to) external view returns (bool) {
        return _s().allow[agent][to];
    }

    receive() external payable {}
}
