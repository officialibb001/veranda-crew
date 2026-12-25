// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;
import {ERC721} from "@openzeppelin/contracts/token/ERC721/ERC721.sol";
import {Context} from "@openzeppelin/contracts/utils/Context.sol";
import {Strings} from "@openzeppelin/contracts/utils/Strings.sol";
import {Base64} from "@openzeppelin/contracts/utils/Base64.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";

import {GoodBuildContext} from "./goodbuild/GoodBuildContext.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";

error AlreadySetUp();
error NotForThisWallet();
error CheckTheDetails();
error NotOpenRightNow();
error AlreadyDone();
error NothingToCollect();

abstract contract StudioApp is ReentrancyGuard, GoodBuildContext {
    using SafeERC20 for IERC20;

    IERC20 public immutable gd;
    /// The person this app belongs to: their own wallet, passed in, because GoodBuild's daily contract deploys it.
    address public publisher;
    /// G$ this app holds for people. Never more than its balance.
    uint256 public held;

    event MoneyIn(address indexed from, uint256 amount);
    event MoneyOut(address indexed to, uint256 amount);

    constructor(IERC20 gd_, address publisher_) {
        gd = gd_;
        if (publisher_ != address(0)) _start(publisher_);
    }

    /// Runs only while a pointer to the master is being created: a contract has no code until its creation ends.
    function setUp(address publisher_) external {
        if (address(this).code.length != 0 || publisher_ == address(0)) revert AlreadySetUp();
        _start(publisher_);
    }

    function _start(address publisher_) private {
        publisher = publisher_;
        _begin();
    }

    function _begin() internal virtual {}

    modifier onlyPublisher() {
        if (_msgSender() != publisher) revert NotForThisWallet();
        _;
    }

    function _take(uint256 amount) internal {
        if (amount == 0) revert CheckTheDetails();
        held += amount;
        emit MoneyIn(_msgSender(), amount);
        gd.safeTransferFrom(_msgSender(), address(this), amount);
    }

    function _give(address to, uint256 amount) internal {
        if (amount == 0) return;
        held -= amount;
        emit MoneyOut(to, amount);
        gd.safeTransfer(to, amount);
    }

    function _words(string calldata text) internal pure {
        if (bytes(text).length == 0 || bytes(text).length > 96) revert CheckTheDetails();
    }

    /// Longer writing: a page, a pitch, a message.
    function _long(string calldata text) internal pure {
        if (bytes(text).length == 0 || bytes(text).length > 280) revert CheckTheDetails();
    }

    /// Which records a page holds, newest first: the place after its newest one, and how many it has.
    function _page(uint256 count, uint256 back, uint256 size) internal pure returns (uint256 top, uint256 shown) {
        top = back > count / size ? 0 : count - back * size;
        shown = _min(top, size);
    }

    function _pages(uint256 count, uint256 size) internal pure returns (uint256) { return count == 0 ? 1 : (count + size - 1) / size; }

    function _min(uint256 a, uint256 b) internal pure returns (uint256) {
        return a < b ? a : b;
    }
}

contract VerandaCrew33af is ERC721, StudioApp {
    using Strings for uint256;

    uint256 public minted;

    constructor(IERC20 gd_, address publisher_) ERC721("", "") StudioApp(gd_, publisher_) {}

    function name() public pure override returns (string memory) { return "Crew Pass"; }
    function symbol() public pure override returns (string memory) { return "CREW"; }

    function _msgSender() internal view override(Context, GoodBuildContext) returns (address) { return GoodBuildContext._msgSender(); }
    function _msgData() internal view override(Context, GoodBuildContext) returns (bytes calldata) { return GoodBuildContext._msgData(); }
    function _contextSuffixLength() internal view override(Context, GoodBuildContext) returns (uint256) { return GoodBuildContext._contextSuffixLength(); }

    /// The whole NFT is on Celo: its picture and details come from this contract, not from a website.
    function _art(string memory title, string memory line, string memory colour, uint256 id) private pure returns (string memory) {
        string memory image = Base64.encode(abi.encodePacked(
            '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 320 420"><rect width="320" height="420" rx="24" fill="', colour,
            '"/><circle cx="160" cy="165" r="', (50 + id * 17 % 45).toString(), '" fill="#fff" opacity=".22"/><circle cx="', (90 + id * 53 % 140).toString(),
            '" cy="150" r="34" fill="#fff" opacity=".5"/><g fill="#fff" font-family="sans-serif" text-anchor="middle"><text x="160" y="318" font-size="26" font-weight="700">', title,
            '</text><text x="160" y="350" font-size="17">', line, "</text></g></svg>"));
        return string.concat("data:application/json;base64,", Base64.encode(abi.encodePacked(
            '{"name":"', title, " #", id.toString(), '","description":"', line, '","image":"data:image/svg+xml;base64,', image, '"}')));
    }

    error GuestListIsFull();
    error OnePassEach();

    struct PassInfo { uint256 id; address owner; uint256 until; uint256 visits; address[] guests; address[] asking; }
    struct Look { uint256 time; uint256 pages; uint256 price; uint256 season; uint256 members; uint256 visits; uint256 takings; uint256 myPass; uint256 guestOf; bool tappedToday; PassInfo mine; PassInfo host; PassInfo[] passes; }

    uint256 public price;
    uint256 public season;
    uint256 public visits;
    uint256 public takings;
    mapping(uint256 => PassInfo) private info;
    mapping(address => uint256) public passOf;
    mapping(address => uint256) public guestOf;
    mapping(address => uint256) public askedFor;
    mapping(address => uint256) public lastTap;

    function openSeason(uint256 price_, uint256 days_) external onlyPublisher {
        if (price_ == 0 || days_ == 0 || days_ > 365) revert CheckTheDetails();
        (price, season) = (price_, days_ * 1 days);
    }

    function getPass(uint256 price_) external nonReentrant {
        address me = _msgSender();
        if (price == 0) revert NotOpenRightNow();
        if (price_ != price) revert CheckTheDetails();
        uint256 id = passOf[me];
        if (id == 0) {
            id = ++minted;
            info[id].id = id;
            _mint(me, id);
        }
        uint256 from = info[id].until > block.timestamp ? info[id].until : block.timestamp;
        info[id].until = from + season;
        takings += price;
        _take(price);
    }

    function askToBeGuest(uint256 id) external {
        address me = _msgSender();
        _requireOwned(id);
        if (passOf[me] != 0 || guestOf[me] != 0 || askedFor[me] != 0) revert AlreadyDone();
        if (info[id].asking.length >= 6) revert GuestListIsFull();
        askedFor[me] = id;
        info[id].asking.push(me);
    }

    function answerGuest(address friend, bool yes) external {
        uint256 id = passOf[_msgSender()];
        if (id == 0 || askedFor[friend] != id) revert NotForThisWallet();
        askedFor[friend] = 0;
        address[] storage asking = info[id].asking;
        for (uint256 i; i < asking.length; ++i) {
            if (asking[i] == friend) { asking[i] = asking[asking.length - 1]; asking.pop(); break; }
        }
        if (!yes) return;
        if (info[id].guests.length >= 2) revert GuestListIsFull();
        guestOf[friend] = id;
        info[id].guests.push(friend);
    }

    function isIn(address who) public view returns (bool) {
        uint256 id = passOf[who] != 0 ? passOf[who] : guestOf[who];
        return id != 0 && info[id].until > block.timestamp;
    }

    function tapIn() external {
        address me = _msgSender();
        if (!isIn(me)) revert NotForThisWallet();
        if (lastTap[me] == block.timestamp / 1 days) revert AlreadyDone();
        lastTap[me] = block.timestamp / 1 days;
        ++visits;
        ++info[passOf[me] != 0 ? passOf[me] : guestOf[me]].visits;
    }

    function collect() external onlyPublisher nonReentrant {
        uint256 out = takings;
        if (out == 0) revert NothingToCollect();
        takings = 0;
        _give(publisher, out);
    }

    function _update(address to, uint256 id, address auth) internal override returns (address from) {
        if (to != address(0) && passOf[to] != 0) revert OnePassEach();
        from = super._update(to, id, auth);
        passOf[from] = 0;
        passOf[to] = id;
    }

    function tokenURI(uint256 id) public view override returns (string memory) {
        _requireOwned(id);
        return _art("Crew Pass", string.concat(info[id].visits.toString(), " visits"), "#3d1f8a", id);
    }

    function look(address user, uint256 back) external view returns (Look memory v) {
        v.time = block.timestamp;
        v.pages = _pages(minted, 12);
        v.price = price;
        v.season = season;
        v.members = minted;
        v.visits = visits;
        v.takings = takings;
        v.myPass = passOf[user];
        v.guestOf = guestOf[user] != 0 ? guestOf[user] : askedFor[user];
        v.tappedToday = lastTap[user] == block.timestamp / 1 days;
        if (v.myPass != 0) v.mine = _passInfo(v.myPass);
        if (v.guestOf != 0) v.host = _passInfo(v.guestOf);
        (uint256 top, uint256 size) = _page(minted, back, 12);
        v.passes = new PassInfo[](size);
        for (uint256 i; i < size; ++i) v.passes[i] = _passInfo(top - i);
    }

    function _passInfo(uint256 id) private view returns (PassInfo memory pass) {
        pass = info[id];
        pass.owner = ownerOf(id);
    }
}
