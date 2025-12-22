// SPDX-License-Identifier: MIT
pragma solidity ^0.8.27;

import {FHE, ebool, euint32, externalEuint32} from "@fhevm/solidity/lib/FHE.sol";
import {ZamaEthereumConfig} from "@fhevm/solidity/config/ZamaConfig.sol";

/// @title VoteKey - fully homomorphic encrypted voting
/// @notice Supports poll creation, encrypted voting, public decryption after the deadline, and on-chain verification.
contract VoteKey is ZamaEthereumConfig {
    struct Poll {
        string title;
        string description;
        string[] options;
        uint256 startTime;
        uint256 endTime;
        bool ended;
        bool resultsPublished;
        euint32[] encryptedCounts;
        uint256[] publishedCounts;
    }

    Poll[] private _polls;
    mapping(uint256 => mapping(address => bool)) private _hasVoted;

    event PollCreated(uint256 indexed pollId, string title, uint256 startTime, uint256 endTime);
    event VoteCast(uint256 indexed pollId, address indexed voter);
    event PollFinalized(uint256 indexed pollId);
    event ResultsPublished(uint256 indexed pollId, uint256[] clearResults);

    error InvalidOptionCount();
    error PollNotActive();
    error PollNotEnded();
    error AlreadyVoted();
    error ResultsAlreadyPublished();
    error LengthMismatch();

    /// @notice Create a new poll with 2-4 options and a voting window.
    function createPoll(
        string memory title,
        string memory description,
        string[] memory options,
        uint256 startTime,
        uint256 endTime
    ) external returns (uint256 pollId) {
        uint256 optionCount = options.length;
        if (optionCount < 2 || optionCount > 4) {
            revert InvalidOptionCount();
        }
        if (endTime <= startTime || endTime <= block.timestamp) {
            revert PollNotActive();
        }

        _polls.push();
        pollId = _polls.length - 1;
        Poll storage poll = _polls[pollId];
        poll.title = title;
        poll.description = description;
        poll.startTime = startTime;
        poll.endTime = endTime;

        for (uint256 i = 0; i < optionCount; i++) {
            poll.options.push(options[i]);
            poll.encryptedCounts.push(FHE.asEuint32(0));
            FHE.allowThis(poll.encryptedCounts[i]);
        }

        emit PollCreated(pollId, title, startTime, endTime);
    }

    /// @notice Cast an encrypted vote for a poll option.
    /// @param pollId Target poll id.
    /// @param encryptedChoice Encrypted option index.
    /// @param inputProof Proof provided by the relayer.
    function castVote(uint256 pollId, externalEuint32 encryptedChoice, bytes calldata inputProof) external {
        Poll storage poll = _polls[pollId];
        if (block.timestamp < poll.startTime || block.timestamp >= poll.endTime || poll.ended) {
            revert PollNotActive();
        }
        if (_hasVoted[pollId][msg.sender]) {
            revert AlreadyVoted();
        }

        euint32 choice = FHE.fromExternal(encryptedChoice, inputProof);
        uint256 optionCount = poll.options.length;

        for (uint256 i = 0; i < optionCount; i++) {
            ebool isMatch = FHE.eq(choice, FHE.asEuint32(uint32(i)));
            euint32 incremented = FHE.add(poll.encryptedCounts[i], FHE.asEuint32(1));
            poll.encryptedCounts[i] = FHE.select(isMatch, incremented, poll.encryptedCounts[i]);
            FHE.allowThis(poll.encryptedCounts[i]);
        }

        _hasVoted[pollId][msg.sender] = true;
        emit VoteCast(pollId, msg.sender);
    }

    /// @notice Finalize a poll after the end time and make the tallies publicly decryptable.
    function finalizePoll(uint256 pollId) external {
        Poll storage poll = _polls[pollId];
        if (poll.ended || block.timestamp < poll.endTime) {
            revert PollNotEnded();
        }

        poll.ended = true;
        for (uint256 i = 0; i < poll.encryptedCounts.length; i++) {
            poll.encryptedCounts[i] = FHE.makePubliclyDecryptable(poll.encryptedCounts[i]);
        }

        emit PollFinalized(pollId);
    }

    /// @notice Submit clear results with a KMS proof after public decryption.
    /// @param pollId Target poll id.
    /// @param abiEncodedClearValues ABI encoded clear counts in the same order as handles.
    /// @param decryptionProof Proof returned by the relayer/KMS.
    function publishResults(
        uint256 pollId,
        bytes calldata abiEncodedClearValues,
        bytes calldata decryptionProof
    ) external {
        Poll storage poll = _polls[pollId];
        if (!poll.ended) {
            revert PollNotEnded();
        }
        if (poll.resultsPublished) {
            revert ResultsAlreadyPublished();
        }

        uint256 optionCount = poll.options.length;
        bytes memory encodedValues = abiEncodedClearValues;
        if (encodedValues.length != optionCount * 32) {
            revert LengthMismatch();
        }

        bytes32[] memory handles = new bytes32[](optionCount);
        for (uint256 i = 0; i < optionCount; i++) {
            handles[i] = FHE.toBytes32(poll.encryptedCounts[i]);
        }

        FHE.checkSignatures(handles, abiEncodedClearValues, decryptionProof);

        uint256[] memory clearCounts = new uint256[](optionCount);
        for (uint256 i = 0; i < optionCount; i++) {
            uint256 value;
            assembly {
                value := mload(add(add(encodedValues, 0x20), mul(i, 0x20)))
            }
            clearCounts[i] = value;
        }

        poll.resultsPublished = true;
        poll.publishedCounts = clearCounts;

        emit ResultsPublished(pollId, clearCounts);
    }

    /// @notice Get poll summary.
    function getPoll(uint256 pollId)
        external
        view
        returns (string memory, string memory, string[] memory, uint256, uint256, bool, bool)
    {
        Poll storage poll = _polls[pollId];
        return (
            poll.title,
            poll.description,
            poll.options,
            poll.startTime,
            poll.endTime,
            poll.ended,
            poll.resultsPublished
        );
    }

    /// @notice Get the encrypted tally handles for a poll.
    function getResultHandles(uint256 pollId) external view returns (bytes32[] memory handles) {
        Poll storage poll = _polls[pollId];
        uint256 optionCount = poll.encryptedCounts.length;
        handles = new bytes32[](optionCount);
        for (uint256 i = 0; i < optionCount; i++) {
            handles[i] = FHE.toBytes32(poll.encryptedCounts[i]);
        }
    }

    /// @notice Read the encrypted counts for a poll.
    function getEncryptedCounts(uint256 pollId) external view returns (euint32[] memory) {
        return _polls[pollId].encryptedCounts;
    }

    /// @notice Get the decrypted results if they were published.
    function getPublishedCounts(uint256 pollId) external view returns (uint256[] memory) {
        return _polls[pollId].publishedCounts;
    }

    /// @notice Return the number of polls created.
    function getPollCount() external view returns (uint256) {
        return _polls.length;
    }

    /// @notice Check whether an address has already voted in a poll.
    function hasVoted(uint256 pollId, address voter) external view returns (bool) {
        return _hasVoted[pollId][voter];
    }
}
