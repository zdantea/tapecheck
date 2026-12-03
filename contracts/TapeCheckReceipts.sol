// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

/// @title TapeCheckReceipts
/// @notice On-chain receipts for TapeCheck pre-buy checks of TapeOut
///         processors/circuits on X Layer. A receipt anchors the hash of a
///         pinned-block snapshot (factory/market/processor reads) plus a
///         simple verdict, so anyone can later verify what the checker saw.
/// @dev Deliberately minimal: no funds, no admin, no upgrade path.
contract TapeCheckReceipts {
    struct Receipt {
        address checker;      // who anchored the check
        address processor;    // TapeOut processor (cpuAt) checked
        bytes32 snapshotHash; // keccak256 of the canonical snapshot JSON
        uint64 blockNumber;   // X Layer block the snapshot was pinned to
        uint8 verdict;        // 0=unknown, 1=ok, 2=caution, 3=avoid
        uint64 timestamp;
    }

    Receipt[] public receipts;
    mapping(address => uint256[]) private _byProcessor;
    mapping(bytes32 => uint256) private _indexByHash; // snapshotHash -> id+1

    event ReceiptAnchored(
        uint256 indexed id,
        address indexed processor,
        address indexed checker,
        bytes32 snapshotHash,
        uint64 blockNumber,
        uint8 verdict
    );

    error BadVerdict();
    error DuplicateSnapshot();

    /// @notice Anchor a check receipt. The same snapshot hash can only be
    ///         anchored once, so receipts stay a clean public log.
    function anchorReceipt(
        address processor,
        bytes32 snapshotHash,
        uint64 blockNumber,
        uint8 verdict
    ) external returns (uint256 id) {
        if (verdict > 3) revert BadVerdict();
        if (_indexByHash[snapshotHash] != 0) revert DuplicateSnapshot();
        id = receipts.length;
        receipts.push(
            Receipt({
                checker: msg.sender,
                processor: processor,
                snapshotHash: snapshotHash,
                blockNumber: blockNumber,
                verdict: verdict,
                timestamp: uint64(block.timestamp)
            })
        );
        _byProcessor[processor].push(id);
        _indexByHash[snapshotHash] = id + 1;
        emit ReceiptAnchored(id, processor, msg.sender, snapshotHash, blockNumber, verdict);
    }

    function receiptCount() external view returns (uint256) {
        return receipts.length;
    }

    function receiptsOf(address processor) external view returns (uint256[] memory) {
        return _byProcessor[processor];
    }

    function receiptByHash(bytes32 snapshotHash) external view returns (bool found, uint256 id) {
        uint256 v = _indexByHash[snapshotHash];
        return (v != 0, v == 0 ? 0 : v - 1);
    }
}
