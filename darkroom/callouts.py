"""Names of places. They are what coaches say, so the tool says them too: site:name:x:y in game units.

The names are those the game shows under its minimap (listed by valorant-api.com). A name whose listed point lies in a
wall was moved into its room by hand, and a site is the middle of all bombs planted there.
"""

RAW = {
    "ascent": "A:Tree:3981:-5939;A:Lobby:4489:-3014;A:Main:5322:-4710;A:Window:4023:-8181;A:Site:5503:-6756;AttackerSide:Spawn:817:-154;B:Lobby:-1902:-3779;B:Main:-1984:-5841;B:Boat House:-4485:-7763;Mid:Bottom:1122:-5952;B:Site:-3935:-7196;Mid:Catwalk:2306:-4426;Mid:Cubby:3387:-5130;DefenderSide:Spawn:1995:-9745;A:Garden:3774:-7551;Mid:Market:1089:-7363;Mid:Courtyard:1223:-4587;Mid:Link:-632:-4280;Mid:Pizza:1802:-7262;A:Rafters:6130:-8210;Mid:Top:2754:-2130;A:Wine:7359:-4689",
    "bind": "A:Exit:7550:5874;A:Link:6366:-1007;A:Lobby:6113:3159;A:Short:7983:804;A:Site:10522:1789;A:Teleporter:9432:490;AttackerSide:Spawn:162:78;B:Exit:8921:-1763;B:Hall:12982:-4942;B:Link:6362:-2621;B:Fountain:5737:-5390;B:Long:7667:-6513;B:Short:7424:-3056;B:Site:11093:-4938;B:Teleporter:9028:-7224;B:Window:8827:-4309;A:Bath:9107:4450;AttackerSide:Cave:3920:257;A:Cubby:8605:175;DefenderSide:Spawn:14642:-1018;B:Elbow:11213:-7095;B:Garden:9144:-5598;A:Lamps:10649:80;A:Tower:12873:2557",
    "haven": "A:Garden:3100:-4684;A:Link:4244:-10716;A:Lobby:3439:-6260;A:Long:6210:-6901;A:Sewer:3453:-7916;A:Site:6364:-9250;AttackerSide:Spawn:1742:-2643;B:Back:1966:-10665;B:Site:1658:-9058;C:Link:-88:-10004;C:Lobby:-1642:-5720;C:Long:-3357:-5991;C:Garage:180:-8000;C:Window:-10:-8993;C:Site:-2542:-9157;C:Cubby:-2120:-6562;DefenderSide:Spawn:2946:-12715;Mid:Doors:151:-6263;Mid:Courtyard:1822:-6713;Mid:Window:1950:-5568;A:Tower:6721:-10473",
    "split": "A:Back:7345:-7858;A:Lobby:6814:-2458;A:Main:6280:-4493;A:Rafters:5435:-6258;A:Ramps:4330:-4750;A:Screens:5649:-8869;A:Sewer:4863:-2367;A:Site:7342:-7058;A:Tower:4637:-6748;AttackerSide:Spawn:1902:60;B:Alley:-1158:-8066;B:Back:-3107:-7417;B:Link:-28:-2370;B:Garage:-2191:-3848;B:Rafters:-637:-6071;B:Site:-2264:-6949;B:Stairs:1061:-6761;B:Tower:169:-5290;B:Lobby:-1272:-1984;DefenderSide:Spawn:2142:-8965;Mid:Bottom:1923:-2899;Mid:Mail:1155:-4809;Mid:Top:2022:-4597;Mid:Vent:3155:-5339",
    "icebox": "B:Garage:-1250:-1425;A:Belt:-7200:-850;A:Nest:-6650:900;A:Pipes:-6150:450;A:Rafters:-6450:4250;A:Screen:-5100:3325;A:Site:-7342:3462;AttackerSide:Spawn:-3890:-3145;B:Yellow:2050:-25;B:Back:251:4269;B:Cubby:1050:-975;B:Green:-450:-700;B:Hall:300:3050;B:Hut:-1425:4400;B:Kitchen:-2221:3404;B:Orange:-632:1700;B:Site:1342:1250;B:Snowman:2250:3960;B:Snow Pile:-1775:2500;B:Tube:-2300:1275;DefenderSide:Spawn:-3373:5514;Mid:Blue:-2825:975;Mid:Boiler:-3375:2925;Mid:Pallet:-4450:1775",
    "breeze": "Mid:Hall:3267:2405;A:Bridge:8400:3525;DefenderSide:Spawn:8900:3525;DefenderSide:Arches:9946:-1867;Mid:Wood Doors:4825:2550;Mid:Pillar:4175:475;Mid:Top:6175:525;Mid:Nest:8650:275;B:Window:2572:-3815;B:Main:4102:-4719;B:Elbow:4675:-2900;B:Site:7409:-4768;B:Tunnel:6450:-1450;A:Ramp:7300:2725;B:Back:7550:-5675;B:Wall:8550:-3000;Mid:Cannon:2900:-1850;Mid:Bottom:2293:498;A:Lobby:1041:3072;A:Shop:2150:4250;A:Site:4982:6726;A:Pyramids:5200:5450;AttackerSide:Spawn:485:777",
    "fracture": "AttackerSide:Bridge:13204:-756;B:Bench:11473:-2897;B:Arcade:10181:-4179;B:Tower:9155:-5601;B:Site:8160:-5328;B:Generator:8362:-3380;B:Link:9198:-2741;B:Canteen:7111:-3138;A:Link:8578:1302;DefenderSide:Spawn:9156:-677;B:Main:5967:-5343;B:Tree:4965:-4109;B:Tunnel:7402:-4058;A:Hall:5064:2058;A:Door:5808:1940;A:Rope:6639:1053;A:Main:5879:3451;A:Site:8146:3602;A:Drop:9307:2826;A:Dish:11297:1392;A:Gate:12962:1565;AttackerSide:Spawn:4346:-948",
    "pearl": "B:Hall:7980:-4052;Mid:Doors:5410:34;Mid:Connector:6266:1880;DefenderSide:Water:7123:430;DefenderSide:Spawn:10154:1155;A:Flowers:9166:3329;A:Secret:9495:4977;A:Dugout:8046:5570;A:Site:7439:4492;DefenderSide:Records:8704:-559;Mid:Top:2444:1682;B:Tunnel:7518:-1811;B:Tower:7255:-2536;A:Main:5146:5834;A:Restaurant:3301:3263;B:Link:5212:-2140;A:Art:5014:2736;A:Link:6991:2934;Mid:Plaza:3696:627;Mid:Shops:2246:-1020;B:Club:2114:-2536;B:Ramp:2246:-4908;B:Main:4092:-5040;B:Site:6505:-4219;B:Screen:6332:-5172;AttackerSide:Spawn:533:693",
    "lotus": "A:Top:9260:5046;A:Drop:9516:6093;A:Site:7558:5992;A:Hut:8043:5557;A:Tree:6150:5557;A:Door:5609:5204;A:Main:5288:4160;A:Rubble:4401:4918;A:Root:4401:3294;A:Lobby:2686:2927;C:Lobby:2010:-1984;B:Pillars:3565:668;B:Main:4877:-48;C:Door:4819:-1753;B:Site:6558:451;A:Link:6011:2088;B:Upper:7683:1517;C:Waterfall:6720:-1994;C:Link:7504:-1378;A:Stairs:8258:3861;C:Mound:3644:-2550;C:Main:5027:-2738;C:Bend:5658:-5281;C:Site:6258:-4865;C:Hall:7902:-4266;C:Gravel:8937:-1752;DefenderSide:Spawn:9687:1698;AttackerSide:Spawn:1401:777",
    "sunset": "B:Boba:2992:-3992;Mid:Tiles:-712:886;B:Market:399:-2510;B:Site:757:-4547;B:Main:-1330:-4486;B:Lobby:-3059:-1892;Mid:Bottom:-1330:-1522;Mid:Courtyard:399:-287;A:Lobby:-2935:2430;A:Main:-959:3665;A:Link:1510:2553;A:Site:2445:3615;A:Elbow:769:5332;A:Alley:3363:4035;DefenderSide:Spawn:5339:-163;Mid:Top:2622:-657;AttackerSide:Spawn:-4170:824",
    "abyss": "A:Bridge:5700:-375;A:Link:2800:-2450;A:Lobby:3250:3400;A:Main:3800:1650;A:Site:4699:-358;AttackerSide:Spawn:950:4950;A:Tower:3025:-125;Mid:Bend:-1700:1075;B:Link:-2000:-2350;B:Lobby:-3650:4025;B:Main:-4450:1525;B:Nest:-4975:2150;Mid:Bottom:-400:575;B:Site:-5567:-839;Mid:Catwalk:600:525;B:Danger:-5850:700;DefenderSide:Spawn:891:-4529;Mid:Library:-325:-600;A:Secret:3775:-3850;A:Security:4900:-2975;Mid:Top:775:-2375;B:Tower:-3925:-2500;A:Vent:1700:-325",
    "corrode": "A:Crane:3630:-3281;A:Elbow:5632:-2468;A:Link:1783:-1050;A:Lobby:2879:2664;A:Main:3630:1037;A:Pocket:5583:-799;A:Site:3851:-2358;AttackerSide:Spawn:0:4667;A:Yard:3755:-590;B:Arch:-4631:-5346;B:Elbow:-5592:-2925;B:Link:-1292:-1825;B:Lobby:-1667:2775;B:Main:-3254:286;Mid:Bottom:-250:1412;B:Site:-3743:-1558;B:Tower:-3379:-3219;DefenderSide:Spawn:8:-5750;Mid:Stairs:250:-715;Mid:Window:250:-2968;Mid:Top:0:-2030",
    "summit": "Mid:Bottom:7500:5825;Mid:Top:4025:6525;A:Lobby:3175:8625;A:Main:5500:8625;A:Garden:7675:9925;A:Site:7258:11021;A:Art:9525:9925;A:Cave:9525:12125;A:Hall:9525:8600;A:Link:8250:8050;B:Lobby:5125:3225;DefenderSide:Spawn:12075:6175;Mid:Window:8700:5825;B:Gym:10525:3100;B:Trophy:9075:3675;B:Tower:10175:1450;B:Drop:9850:75;B:Site:8758:1530;B:Link:7500:3775;Mid:Fountain:5675:6175;Mid:Bend:6475:7850;Mid:Tiles:4961:4234;B:Main:6500:1850;AttackerSide:Spawn:1100:-100",
}


def _name(side: str, place: str) -> str:
    if side == "AttackerSide":
        return "Attacker spawn" if place == "Spawn" else place
    if side == "DefenderSide":
        return "Defender spawn" if place == "Spawn" else place
    return f"{side} {place}"


def of(map_: str) -> list[tuple[str, str, int, int]]:
    """(name, site letter or '', x, y)"""
    out = []
    for part in RAW.get(map_, "").split(";"):
        if part:
            side, place, x, y = part.split(":")
            out.append((_name(side, place), side if len(side) == 1 else "", int(x), int(y)))
    return out
