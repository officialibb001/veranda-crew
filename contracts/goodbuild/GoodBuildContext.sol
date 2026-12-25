// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Context} from "@openzeppelin/contracts/utils/Context.sol";

/// GoodBuild template: every tap in a GoodBuild app counts as GoodBuild activity (D255).
/// A person's tap can go through GoodBuildTap, GoodBuild's registered contract on Celo, which calls this app with the
/// person's address added at the end (ERC-2771). Then _msgSender() is the person, never GoodBuildTap. Called directly,
/// _msgSender() is msg.sender, as before. Use _msgSender() for "who is calling", never msg.sender.
/// Only Celo mainnet has GoodBuildTap; on any other chain nothing is trusted.
abstract contract GoodBuildContext is Context {
    /// GoodBuildTap on Celo mainnet (its fixed, upgradeable address).
    address private constant GOODBUILD_TAP_CELO = 0x3b13ccd124366de0320Ed336C402c0EAD5E145ED;

    function goodBuildTap() public view returns (address) {
        return block.chainid == 42220 ? GOODBUILD_TAP_CELO : address(0);
    }

    function isTrustedForwarder(address forwarder) public view virtual returns (bool) {
        return forwarder != address(0) && forwarder == goodBuildTap();
    }

    function _msgSender() internal view virtual override returns (address) {
        uint256 length = msg.data.length;
        if (length >= 20 && isTrustedForwarder(msg.sender)) return address(bytes20(msg.data[length - 20:]));
        return super._msgSender();
    }

    function _msgData() internal view virtual override returns (bytes calldata) {
        uint256 length = msg.data.length;
        if (length >= 20 && isTrustedForwarder(msg.sender)) return msg.data[:length - 20];
        return super._msgData();
    }

    function _contextSuffixLength() internal view virtual override returns (uint256) {
        return isTrustedForwarder(msg.sender) ? 20 : 0;
    }
}
