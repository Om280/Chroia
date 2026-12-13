"""What words mean in colour. Pure data plus a lookup that tolerates plurals, endings and near misses.

Colours are written as hex because that is how designers check them; the Rust engine turns them into OKLCH targets.
"""
import difflib
import math
from dataclasses import dataclass
from functools import lru_cache

from .. import engine

_COLOURS = """
red #c62f35; crimson #a51c30; scarlet #d3311f; ruby #9b1b3b; cherry #a6192e; burgundy #5e1426; maroon #5c1a1b; wine #5a1a2e;
bordeaux #4c1223; oxblood #4a0f14; claret #6f1730; brick #9c4332; brick red #9c3a2c; rust #a5502c; vermilion #d9432a;
cardinal #a31f34; carmine #a0103a; blood red #7a0c14; raspberry #b02a5b; strawberry #d94a5b; tomato #d64933; garnet #6d1a2d;
cranberry #93203b; pomegranate #a1223f; merlot #56182a; lipstick red #b8132f; poppy #dc4530; redwood #8a4636; cinnabar #cf4a33;
pink #e79ab0; blush #ecc4bf; blush pink #ecc4bf; rose #d1788a; dusty rose #c4919a; dusty pink #cfa3a3; salmon #ee9a84;
coral #ec7a62; hot pink #ea3c94; fuchsia #cf2a95; magenta #cc2a8c; bubblegum #f29bc1; flamingo #f08a98; peony #dd85a6;
watermelon #e5596e; shell pink #f3d3cb; rose gold #c9907f; shrimp #ee9c85; carnation #efa4b6; millennial pink #edc5c0;
baby pink #f4cfd7; cerise #c52a63; old rose #b47a7b; ballet pink #f2d8d8; pale pink #f3d5d9; mauve #a7869d; puce #8a6169;
orange #e9802d; burnt orange #bd5a1f; tangerine #ee8534; apricot #f3b584; peach #f5bfa0; terracotta #bf6a4a; pumpkin #d0722d;
persimmon #df6136; clay #b4785c; copper #b0693f; bronze #8c6a3f; amber #dd9a2e; marigold #eaa42d; cantaloupe #f4b77e;
paprika #a9452a; cayenne #a53c22; sienna #9a5232; burnt sienna #a7532f; cinnamon #9a5a34; nectarine #f0915f; papaya #f09a5c;
yellow #f0cc45; gold #cf9d3d; golden #d9a441; mustard #c6952c; ochre #c08a35; saffron #e8a726; lemon #f2df5c; canary #f5de5a;
butter #f5e3a3; buttercream #f5ebcb; honey #d99d38; maize #efcf6a; straw #dcc685; champagne #ecdcc0; chartreuse #b3cc3a;
sunflower #efb92e; citrine #d9c040; primrose #f0e6a8; old gold #b08d3c; brass #b08d4b; dandelion #f1c93f; flax #e5d69a;
pale yellow #f4e8b0; turmeric #d8962a; citron #cfcb52;
green #4a8a52; forest green #2c4a36; emerald #17785a; sage #9caf94; sage green #9caf94; olive #73703a; olive green #73703a;
moss #6f7a45; moss green #6f7a45; mint #b3dec6; mint green #b3dec6; jade #4b9a7c; lime #a9cf46; lime green #a3cf3f;
pistachio #bccf98; fern #5f8a52; hunter green #2e4a37; bottle green #1c4234; avocado #77803c; seafoam #a5d4c2; sea green #3f8a70;
eucalyptus #8fa899; pine #2d4d42; juniper #42594c; basil #4d6a3b; army green #57592f; khaki #b4a77d; celadon #b0cdb3;
malachite #1f7d55; viridian #3d7a69; kelly green #3c9440; spring green #9bcd72; grass green #5f9645; racing green #1d3f2f;
matcha #a6b76a; pea green #98aa55; spearmint #7fc4a0; verdigris #5d9a8c; lichen #a7b093; spruce #2f4b45; neon green #6fe03a;
teal #1f7a7a; turquoise #3bb5ac; aqua #7accc8; cyan #33b7d0; petrol #1d4e5c; peacock #14636f; robin egg blue #8fd0cf;
blue green #2a7f86; duck egg #c3d8d0; lagoon #2d8f98; deep teal #12494f; patina #74a394; pool #66c1cb;
blue #3568b0; navy #1d2b4f; navy blue #1d2b4f; royal blue #2c4fae; cobalt #1f4ba3; azure #3f8fd6; cerulean #3c8ab8;
sky blue #93c0e0; baby blue #bad6ea; powder blue #b7cfdd; denim #48658c; indigo #36347a; sapphire #1d4590; midnight blue #161f3d;
steel blue #5b7f9d; slate blue #5f6f8c; cornflower #7395da; periwinkle #9aa2dc; ice blue #d3e5ec; electric blue #1f63ff;
prussian blue #1b3350; ultramarine #2b3a9e; dusty blue #8ba3b6; cadet blue #64909c; ink blue #1c2740; wedgwood #6f92b4;
glacier #bfd8e0; klein blue #1a36b0; dusk blue #4a5578; french blue #4571ac; aegean #2c6488; ocean blue #1f5f86;
pale blue #cbdde8; storm blue #45566a; neon blue #2b6bff;
purple #7a4a9c; violet #7350ae; lavender #b6a5d8; lilac #c8aed3; plum #64305a; eggplant #40284a; aubergine #40284a;
amethyst #9068b4; orchid #bf78bd; grape #5c3777; mulberry #7a2f58; wisteria #a998cd; heather #a393ad; byzantium #6a2c62;
thistle #cbb9d0; boysenberry #6e2a50; iris #6a5cb0; ultraviolet #5f3cc0; royal purple #55308a; neon purple #a23cf5;
pale lavender #ded5ea; tyrian purple #561c45;
brown #7a5138; chocolate #4c2f22; espresso #33231c; mocha #7d5f4e; caramel #b97f4a; toffee #935e35; tan #cbab85;
beige #ddcdb3; chestnut #74402c; mahogany #57291f; walnut #5b4232; umber #5e4632; burnt umber #6f3d2a; sepia #8a6a49;
taupe #948577; camel #bd9564; sand #dcc6a0; fawn #cfae87; hazel #8e6f45; cognac #95502b; tobacco #775533; cocoa #6a4838;
oak #b48e62; nutmeg #835a3d; cedar #8c553f; driftwood #a39280; oatmeal #ded2bd; biscuit #e2cba5; wheat #e6cf9f; teak #a0713f;
rosewood #66322e; buff #dcbf91; ecru #d8ccb2; russet #83452c; ginger #b5672f; latte #c3a284; dark brown #3f2a20;
mushroom grey #b3a597; putty #c6baa5; coffee brown #55392a;
white #f6f4ef; ivory #f4eedd; cream #f3e8cf; eggshell #f1eadb; pearl #e8e3da; alabaster #efebe1; bone #e6decb; linen #eae2d2;
off white #f3efe6; snow white #f3f6f8; chalk #f0eee8; parchment #e9dcc0; vanilla #f3e6c0; milk #f5f1e8; porcelain #edf0ef;
pure white #ffffff;
black #17171a; jet #131316; onyx #1b1b1f; ebony #231d1a; ink #1a2030; charcoal #363a40; coal #25272b; obsidian #16161c;
graphite #45484d; grey #8d9093; silver #bfc3c7; slate #586470; ash #b1b1ac; smoke #9a9b9c; pewter #85888c; gunmetal #363e46;
lead grey #54585d; iron #474b50; steel grey #748089; dove grey #c1bfbb; greige #bfb5a6; platinum #dfdfdc; off black #1f1f21;
storm grey #606b75; warm grey #a39b92; cool grey #939ba3; limestone #d5c9b2; sandstone #cfb08a; pale grey #d9dadb;
dark grey #43464a; light grey #cfd1d2; near black #141519; pebble #a8a397; basalt #3a3c40;
naples yellow #f3d587; aureolin #fdee00; gamboge #e49b0f; jasmine #f8de7e; goldenrod #daa520; mango #f6a02d;
raw umber #826644; raw sienna #d68a59; sorrel #9b6a45; toast #a87f5d; mink #8a7267; peat #3b2f2a; soot #2a2725;
oyster #d8d3c5; bisque #ffe4c4; safety orange #ff6a13; blood orange #d1401f; venetian red #c80815; rose madder #e33638;
geranium #d9303e; amaranth #e52b50; cordovan #893f45; marsala #955251; beetroot #8e2a52; blackberry #43182f;
damson #4f2a4d; melon #febaad; guava #f0787a; grapefruit #f4826f; plaster pink #dcb8a4; tea rose #f4c2c2; ash rose #b5817d;
rose taupe #905d5d; candyfloss #ffbcd9; shocking pink #fc0fc0; heliotrope #df73ff; mauveine #8d029b; han purple #5218fa;
african violet #b284be; old lavender #796878; lavender grey #c4c3d0; bluebell #7a78c8; ube #8878c3; phthalo blue #000f89;
zaffre #0014a8; oxford blue #002147; delft blue #1f305e; lapis lazuli #26619c; glaucous #6082b6; maya blue #73c2fb;
capri blue #00a5d6; sky grey #b9c7cf; payne grey #536878; celeste #b2ffff; pale teal #8fbcbb; moonstone #3aa8c1;
aquamarine #7fffd4; cobalt teal #3aa99a; persian green #00a693; shamrock #009e60; phthalo green #123524; sap green #507d2a;
loden #50594a; olive drab #6b8e23; reseda #6c7c59; terre verte #7a8b69; asparagus #87a96b; artichoke #8f9779;
laurel green #a9ba9d; cambridge blue #85b09a; sea glass #a9c9bd; tea green #d0f0c0; gooseberry #a8b95c; absinthe #c3d55c;
acid green #b0bf1a; electric lime #ccff00; neon yellow #e7ff3a; aluminium #a9acb0
"""

# Used inside concept rows only, so "birch" or "fog" typed by a person never counts as a named colour.
_HELPERS = """
daffodil #f2d24e; cypress #34453a; bougainvillea #c13a7c; rice #efe8d6; taxi #efb71f; birch #e6ddcc; rope #b79f78; granite #7c8085;
gentian #3a4fa8; petal #dc98a2; pale glass #cfe0dd; hay #cdb473; burlap #d6c19a; eau de nil #cfdcc0; madder #a33c34; woad #4d6c8a;
lapis #26489a; barn #8e3527; hydrangea #8b9fd0; bamboo #a9a660; bark #54413a; cumin #8f6a3a; hibiscus #e0436b; plush #6a2340;
fog #cdd2d3; mist #d3dadb; cloud #e2e6e8; wet asphalt #33393f; stone #b2a999; concrete #a9a7a2; snow #f3f6f8; moss stone #7f8570;
roast #55392a;
smalt #1f4096; iceberg blue #71a6d2; pewter blue #8ba8b7; kingfisher blue #0f7c9c; ink violet #2d2440;
hooker green #49796b; jungle green #1f7a5a; amazon #3b7a57; camellia #d9486e; sangria #7d0c1a; rhubarb #b5505f;
orchid pink #f2bdcd; hansa yellow #e9d66b; wenge #54453f; drab #967117; nickel #727472; tarmac #3d4145; ember #f0662a;
rosa mexicano #e0218a; jacaranda #8f86cf; adobe #c98a63; red earth #a8492a; travertine #e2d3ba; papyrus #e3d3a6;
international orange #f2501e; honey stone #d3b070; gorse #f0c419; bracken #8f5a2c; loch blue #3d5563; old whisky #c98a35;
chilli #b3261e; sage brush #a3ab93; coral stone #ecdcc6; cochineal #a81c3d; dry grass #b7a66b; lacquer #8f1d14;
chrome #c9d0d4; baize #1f6b4a; neon red #ff3b3f; neon coral #ff665e; falu red #801818; kelp #55502a; kraft #b8926a;
opaline #a8dcd1; electric violet #8b3cf0; willow #b6c18a; cyanotype #16406e; paper white #f7f3e8; blueberry #3c4a82;
egg yolk #f5ac1e; nori #26332b; pickled ginger #f3b7ae; silver leaf #c3ccb8; magnolia #f5e9e4; ivy #35523a; pampas #d9c6ae;
dried rose #a9686a; lotus pink #e9a3b9; fox #c4622d; indian yellow #e3a857
"""

# Words that name a whole range rather than one colour.
_RANGES = """
neutral|oatmeal:d greige:m linen:l taupe:m mushroom grey:m driftwood:m
pastel tone|ballet pink:l pale lavender:l mint:m baby blue:m butter:l lilac:m
earth tone|clay:d olive:m sand:l umber:d ochre:a sienna:m
jewel tone|emerald:d sapphire:d amethyst:m ruby:a garnet:m gold:a
monochrome|charcoal:d pale grey:l grey:m off black:d off white:l
metallic|gunmetal:d silver:l brass:a pewter:m
rainbow|strawberry:a orange:m yellow:m green:m blue:d violet:m
neon light|hot pink:a neon blue:a near black:d neon purple:a cyan:a
"""

# name | group | anchors (colour:role) | chroma, lightness, temperature shifts | contrast | moods | harmony
# Roles: d ground or dominant, m supporting, l light, a accent.
_CONCEPTS = """
sunrise|time|peach:m apricot:d blush:l lavender:m amber:a dusk blue:m|0 .04 .3|soft|hopeful|split
dawn|time|shell pink:l dusty blue:d peach:m lavender:m apricot:a|-.1 .06 .1|soft|quiet, hopeful|split
morning|time|butter:l pale blue:m sage:m honey:a linen:l|0 .06 .2|soft|fresh|
midday|time|azure:d white:l sunflower:a sand:m|.15 .06 .1|strong|bright|
afternoon|time|honey:a sand:l olive:m terracotta:m|0 0 .3|medium|unhurried|
golden hour|time|amber:a apricot:m honey:d burnt sienna:m champagne:l plum:d|.1 0 .5|medium|glowing|analogous
sunset|time|coral:a apricot:m dusty rose:m plum:d amber:a peach:l dusk blue:d|.1 0 .3|medium|wistful|split
dusk|time|dusk blue:d mauve:m dusty rose:a plum:d thistle:l|-.1 -.08 0|soft|hushed|analogous
twilight|time|indigo:d dusk blue:m mauve:m periwinkle:m peach:a pale lavender:l|-.05 -.1 -.2|medium|hushed|
evening|time|dusk blue:d ink:d warm grey:m amber:a champagne:l|-.05 -.1 -.05|medium|settled|complementary
night|time|midnight blue:d ink:d slate blue:m fog:l amber:a|-.05 -.2 -.2|strong|still|complementary
midnight|time|midnight blue:d near black:d indigo:m steel blue:m pearl:l|-.05 -.25 -.3|strong|still, formal|
after dark|time|near black:d plum:m ink:d amber:a pearl:l|0 -.2 0|strong|intimate|
blue hour|time|delft blue:d french blue:m indigo:d periwinkle:m powder blue:l amber:a|.05 -.1 -.35|medium|hushed|analogous
first light|time|glaucous:d lavender grey:m bisque:l melon:a sky grey:l|-.08 .08 0|soft|tentative, hopeful|
small hours|time|oxford blue:d tarmac:d old lavender:m sky grey:l indian yellow:a|-.12 -.2 -.15|strong|sleepless|
eclipse|time|jet:d soot:d ember:a copper:m pearl:l|.02 -.22 .1|strong|ominous|
spring|season|spring green:m blush:m butter:l lilac:m fern:d daffodil:a|.05 .08 .1|soft|fresh|
summer|season|azure:d sunflower:a coral:a white:l sand:m aqua:m|.2 .05 .2|medium|bright|complementary
autumn|season|rust:d mustard:a burgundy:m olive:m cream:l umber:d|.05 -.05 .5|medium|mellow|analogous
winter|season|glacier:l slate:d snow:l pine:d dusty blue:m cranberry:a|-.2 .03 -.5|medium|crisp|
christmas|season|pine:d cranberry:a cream:l old gold:a forest green:d|.05 -.05 .2|strong|festive|complementary
halloween|season|near black:d pumpkin:a eggplant:m bone:l|.15 -.15 .1|strong|playful, eerie|
late summer|season|straw:l ochre:d artichoke:m blackberry:d dusty blue:m goldenrod:a|-.04 .02 .35|medium|mellow|
solstice|season|gamboge:a indigo:d apricot:m sap green:m champagne:l|.1 0 .2|strong|ceremonial|complementary
harvest|season|hay:m pumpkin:a claret:m olive drab:d cream:l toast:m|.02 .02 .45|medium|generous|
thaw|season|glacier:l peat:d asparagus:a sky grey:m mink:m|-.12 .02 -.2|medium|stirring|
rain|weather|slate:d storm grey:m mist:l wet asphalt:d dusty blue:m|-.2 -.06 -.3|soft|reflective|
storm|weather|storm blue:d gunmetal:d storm grey:m cloud:l citrine:a|-.15 -.12 -.35|strong|tense|
fog|weather|fog:l mist:l cool grey:m eucalyptus:m storm grey:d|-.4 .06 -.2|soft|quiet|monochromatic
cloud|weather|cloud:l cool grey:m dusty blue:m slate:d|-.3 .05 -.2|soft|calm|
overcast|weather|cloud:l cool grey:d storm grey:m dusty blue:m|-.35 0 -.25|soft|muted|
snow|weather|snow:l glacier:m cool grey:m slate:d ice blue:l|-.3 .12 -.5|soft|silent|
sun|weather|sunflower:a butter:l apricot:m sky blue:m|.12 .06 .4|medium|cheerful|
wind|weather|dusty blue:d fog:l straw:m eucalyptus:m|-.15 .03 -.1|soft|restless|
frost|weather|ice blue:l glacier:m silver:m slate blue:d|-.25 .1 -.6|soft|crisp|
thunder|weather|gunmetal:d indigo:d storm grey:m citrine:a cloud:l|-.05 -.15 -.3|strong|tense|
aurora|weather|midnight blue:d spearmint:a amethyst:a lagoon:m ice blue:l|.15 -.12 -.4|strong|otherworldly|
starry|weather|midnight blue:d indigo:d champagne:a periwinkle:m pearl:l|0 -.2 -.3|strong|dreamy|
moonlight|weather|ink blue:d silver:l steel blue:m periwinkle:a pearl:l|-.2 -.1 -.5|strong|still|
monsoon|weather|payne grey:d phthalo green:d fern:m mist:l marigold:a|.02 -.1 -.15|medium|drenched|
heatwave|weather|safety orange:a raw sienna:d coral:m jasmine:l bisque:l|.15 .08 .6|medium|shimmering|analogous
drought|weather|raw umber:d clay:m straw:l khaki:m rust:a|-.15 .02 .5|medium|parched|analogous
petrichor|weather|peat:d moss:m wet asphalt:d mist:l sienna:a|-.1 -.08 .05|soft|earthy|
sunshower|weather|sky blue:d naples yellow:a sky grey:m white:l spearmint:m|.05 .08 0|soft|fresh|
city|place|concrete:m gunmetal:d steel grey:m amber:a pale grey:l|-.1 -.04 -.1|medium|urban|
european city|place|limestone:l stone:m slate:d terracotta:a patina:m|-.1 -.02 .05|medium|storied|
paris|place|limestone:l dove grey:m slate blue:d brass:a blush:m|-.15 .03 0|soft|romantic|
london|place|brick:a slate:d fog:l racing green:m stone:m|-.1 -.06 -.1|medium|reserved|
venice|place|aegean:d terracotta:a limestone:l old rose:m patina:m|0 0 .1|medium|faded grandeur|complementary
rome|place|terracotta:d apricot:m limestone:l olive:m umber:d|0 0 .4|medium|sunbaked|analogous
tuscany|place|olive:m terracotta:d wheat:l sienna:m cypress:d ochre:a|0 0 .4|medium|unhurried|analogous
mediterranean|place|aegean:d white:l terracotta:a olive:m sand:m|.1 .05 .1|strong|sunlit|complementary
greece|place|cobalt:d white:l sky blue:m bougainvillea:a sandstone:m|.15 .08 -.1|strong|sunlit|
morocco|place|clay:d cobalt:a saffron:a shell pink:l rust:m jade:m|.15 -.02 .4|strong|spirited|complementary
tokyo|place|near black:d hot pink:a cyan:a indigo:m pale grey:l|.2 -.15 -.2|strong|electric|
kyoto|place|matcha:m vermilion:a ink:d rice:l cedar:m stone:m|-.1 0 .1|medium|composed|
japan|place|indigo:d rice:l vermilion:a stone:m ink:d|-.1 0 0|medium|composed|
new york|place|brick:a graphite:d concrete:m taxi:a pale grey:l|0 -.05 0|strong|restless|
miami|place|flamingo:a aqua:d butter:l white:l coral:m|.15 .08 .2|medium|sunny|
havana|place|turquoise:d coral:a butter:l old rose:m tobacco:d|.1 .02 .3|medium|sun-faded|
iceland|place|basalt:d glacier:l lichen:m steel blue:m moss:a|-.2 0 -.4|medium|remote|
desert|place|sand:l clay:d ochre:m dusty rose:m sage:m sienna:a|-.05 .03 .5|soft|vast|analogous
sahara|place|sandstone:d ochre:m sienna:a champagne:l dusk blue:m|0 .03 .5|medium|vast|
canyon|place|sienna:d terracotta:m clay:m sandstone:l dusk blue:a|.05 0 .5|medium|vast|complementary
ocean|place|ocean blue:d petrol:d seafoam:l aegean:m sand:a|.05 -.04 -.5|medium|deep|
sea|place|aegean:d seafoam:m fog:l petrol:d driftwood:a|0 -.02 -.4|medium|open|
coast|place|dusty blue:d sand:l driftwood:m seafoam:m navy:d|-.1 .05 -.1|soft|breezy|
beach|place|sand:l aqua:m driftwood:m sky blue:d coral:a|.05 .08 .1|soft|easy|
harbour|place|navy:d rust:a fog:l steel blue:m rope:m|-.05 -.05 -.2|medium|weathered|
forest|place|forest green:d moss:m umber:d lichen:l fern:m|-.05 -.12 0|medium|sheltered|analogous
woodland|place|moss:m umber:d fern:m mushroom grey:m lichen:l|-.08 -.08 .1|soft|sheltered|analogous
rainforest|place|bottle green:d fern:m emerald:m orchid:a lichen:l|.1 -.12 0|strong|lush|
jungle|place|bottle green:d fern:m basil:m papaya:a pistachio:l|.12 -.1 .1|strong|lush|
meadow|place|grass green:m straw:l poppy:a cornflower:a sage:d|.08 .05 .1|medium|open|
mountain|place|slate:d spruce:d dusty blue:m snow:l stone:m|-.15 -.03 -.3|medium|vast|
alpine|place|spruce:d snow:l glacier:m granite:m gentian:a|-.1 .02 -.4|strong|clear|
lake|place|steel blue:d spruce:m fog:l pebble:m|-.15 0 -.3|soft|still|
river|place|steel blue:m moss:m pebble:l petrol:d|-.1 0 -.2|soft|flowing|
garden|place|fern:d blush:a sage:m cream:l basil:d|.02 .03 .1|medium|tended|
botanical|place|basil:d sage:m fern:m linen:l forest green:d petal:a|0 0 0|medium|lush|analogous
greenhouse|place|fern:d pale glass:l verdigris:m terracotta:a forest green:d|.02 .03 0|medium|humid, lush|
countryside|place|grass green:m wheat:l hay:m oak:d sky blue:m|0 .03 .2|soft|gentle|
vineyard|place|wine:a olive:d wheat:l umber:d moss:m|0 -.04 .3|medium|mellow|
library|place|walnut:d hunter green:d parchment:l oxblood:a brass:a|-.05 -.15 .3|medium|studious|
museum|place|off white:l warm grey:m graphite:d oxblood:a|-.25 .06 0|medium|composed|
cafe|place|espresso:d latte:m cream:l brick:a sage:m|-.05 -.02 .4|medium|cosy|
bar|place|mahogany:d bottle green:d amber:a brass:m near black:d cream:l|.05 -.2 .3|strong|intimate|
hotel|place|navy:d brass:a ivory:l plush:m walnut:d|0 -.08 .2|medium|polished|
theatre|place|oxblood:d old gold:a near black:d cream:l garnet:m|.05 -.18 .4|strong|dramatic|
cinema|place|near black:d oxblood:a petrol:d amber:a bone:l|.05 -.18 0|strong|dramatic|
church|place|stone:m ink:d sapphire:a old gold:a limestone:l|-.05 -.1 0|strong|solemn|
castle|place|stone:d iron:d garnet:a old gold:a fog:l|-.1 -.1 0|strong|storied|
factory|place|iron:d concrete:m rust:a pale grey:l|-.15 -.08 0|medium|raw|
market|place|saffron:a tomato:a basil:m burlap:l aubergine:d|.15 0 .3|medium|lively|
space|place|near black:d indigo:d ultraviolet:a steel blue:m pearl:l|.05 -.22 -.4|strong|vast|
galaxy|place|near black:d royal purple:d orchid:a ultramarine:m pale lavender:l|.12 -.2 -.3|strong|vast|
underwater|place|petrol:d deep teal:d lagoon:m seafoam:l coral:a|.05 -.1 -.5|medium|weightless|
island|place|lagoon:d sand:l fern:m papaya:a white:l|.12 .06 .1|medium|easy|
tropical|place|fern:d papaya:a lagoon:m hibiscus:a butter:l|.2 .03 .2|strong|lush|
safari|place|khaki:d tobacco:d straw:l army green:m rust:a|-.05 0 .4|medium|rugged|
lisbon|place|limestone:l delft blue:d naples yellow:m terracotta:a tea rose:m|.02 .05 .2|medium|sunlit|complementary
istanbul|place|peacock:d cinnabar:a brass:m limestone:l dusk blue:m|.05 -.05 .15|medium|storied|
mexico city|place|rosa mexicano:a jacaranda:m marigold:a basalt:d sand:l jungle green:d|.15 0 .15|strong|spirited|
bali|place|jungle green:d teak:m basalt:d jasmine:l hibiscus:a fern:m|.05 -.06 .2|medium|lush|
jaipur|place|adobe:d rose madder:a tea rose:l plaster pink:m peacock:m goldenrod:a|.08 .02 .4|medium|sunbaked|
patagonia|place|iceberg blue:d granite:d cayenne:a straw:m snow:l|-.05 0 -.2|strong|remote|complementary
amalfi|place|cerulean:d lemon:a melon:m white:l laurel green:m|.12 .08 .1|medium|sunlit|
seoul|place|celadon:m ink:d cerise:a sky grey:l persian green:m tarmac:d|.06 -.06 -.1|strong|quick|
barcelona|place|adobe:d cobalt teal:a cobalt:a bisque:l gamboge:m|.12 .03 .2|strong|spirited|
berlin|place|concrete:m soot:d acid green:a brick:m pale grey:l|-.05 -.08 -.05|strong|raw|
copenhagen|place|goldenrod:m slate blue:d venetian red:a off white:l sky grey:m|-.02 .02 0|medium|neat|
amsterdam|place|brick:d bottle green:d chalk:l pewter blue:m tangerine:a|-.05 -.05 0|medium|snug|
edinburgh|place|basalt:d heather:m sandstone:m sky grey:l loden:d old whisky:a|-.12 -.08 -.05|medium|storied|
fjord|place|petrol:d spruce:d iceberg blue:m venetian red:a snow:l|-.05 -.05 -.35|strong|clear|
highland|place|heather:m peat:d loch blue:d bracken:a mist:l|-.08 -.08 -.05|medium|windswept|
ireland|place|shamrock:m grass green:d mist:l pebble:m gorse:a loch blue:d|0 0 -.05|medium|open|
cornwall|place|moonstone:d slate:d gorse:a sea glass:l granite:m|.02 .02 -.15|medium|breezy|
cotswolds|place|honey stone:d wisteria:a moss:m cream:l artichoke:m|-.06 .05 .25|soft|gentle|
new orleans|place|damson:d gamboge:a viridian:m tea rose:l soot:d|.05 -.08 .1|strong|sultry|
los angeles|place|melon:m dusty pink:l juniper:d capri blue:a pale yellow:l grapefruit:a|.06 .08 .2|medium|hazy, easy|
san francisco|place|fog:l international orange:a payne grey:d eucalyptus:m pebble:m|-.05 .03 -.1|medium|fresh|
palm springs|place|pool:d flamingo:a adobe:m milk:l goldenrod:m|.1 .08 .2|medium|sunny|
santa fe|place|adobe:d turquoise:a bisque:l chilli:a sage brush:m|.02 0 .35|medium|sunbaked|complementary
prairie|place|hay:d sky grey:l storm blue:m goldenrod:a mink:m|-.06 .04 .15|soft|open|
savanna|place|dry grass:d goldenrod:m raw umber:d blood orange:a bisque:l|.02 .02 .5|medium|vast|analogous
bayou|place|loden:d peat:d citron:a terre verte:m mist:l|-.06 -.12 .05|medium|humid|analogous
egypt|place|papyrus:l lapis lazuli:d raw sienna:m gold:a malachite:m|.05 0 .35|strong|ancient|complementary
zanzibar|place|moonstone:d coral stone:l nutmeg:m mango:a mahogany:d|.08 .03 .2|medium|salt-aired|
shanghai|place|deep teal:d lacquer:a brass:m mist:l rose taupe:m|.02 -.1 .1|strong|glamorous|
hong kong|place|sea green:d concrete:m geranium:a ink blue:d pale glass:l amber:a|.08 -.1 -.1|strong|electric|
bangkok|place|gold:a shocking pink:a juniper:d cool grey:m jasmine:l|.1 -.02 .2|strong|lively|
hanoi|place|goldenrod:d hooker green:m rust:a straw:l wenge:d|.02 -.02 .4|medium|weathered|
rio de janeiro|place|jungle green:d azure:m mango:a bisque:l hibiscus:a|.18 .05 .15|strong|exuberant|
outback|place|red earth:d adobe:m sage brush:m straw:l french blue:a|.08 0 .5|strong|vast|complementary
andes|place|snow:l cochineal:a lapis lazuli:m dry grass:d wenge:d|.04 0 -.05|strong|vast|
himalaya|place|snow:l phthalo blue:d iceberg blue:m granite:d saffron:a|.04 .02 -.35|strong|vast|complementary
arctic|place|snow:l iceberg blue:m pale teal:m payne grey:d celeste:a|-.12 .12 -.6|medium|remote|analogous
tundra|place|lichen:m russet:a stone:m sky grey:l peat:d|-.15 -.02 -.1|medium|remote|
steppe|place|dry grass:d sky blue:m straw:l madder:a sorrel:m|-.04 .04 .15|medium|open|
rooftop|place|terracotta:d sky grey:l slate:d ash rose:m aluminium:m amber:a|-.06 0 .1|medium|airy|
train station|place|iron:d pale glass:l hooker green:m brass:a raw umber:d|-.1 -.08 .05|medium|expectant|
lighthouse|place|white:l venetian red:a payne grey:d sky grey:m oxford blue:d|.02 .03 -.2|strong|watchful|
underground|place|off white:l gunmetal:d safety orange:a nickel:m smalt:m|-.05 -.05 -.2|strong|brisk|
diner|place|chrome:l geranium:a soot:d spearmint:m cream:l|.06 .02 .05|strong|cheerful|
motel|place|dusty pink:m tarmac:d aqua:a drab:m bisque:l neon red:a|.05 -.02 .1|medium|transient|
casino|place|baize:d cardinal:a gold:a soot:d cream:l|.1 -.12 .1|strong|risky|
courtyard|place|chalk:l terracotta:a laurel green:m stone:d jasmine:m|-.06 .06 .25|medium|shaded|
orchard|place|asparagus:d geranium:a tea green:l bark:d jasmine:m|.02 .02 .15|medium|ripe|
cave|place|basalt:d peat:d nickel:m moonstone:a limestone:l|-.2 -.16 -.05|strong|hushed|
waterfall|place|hooker green:d wet asphalt:d celeste:a sky grey:l sea glass:m moss:m|-.04 -.02 -.3|medium|rushing|
volcano|place|soot:d international orange:a basalt:d falu red:m ash:l|.12 -.18 .3|strong|fierce|
coral reef|place|guava:a cobalt teal:d phthalo blue:d mango:a celeste:l african violet:m|.2 .02 -.1|strong|teeming|
tide pool|place|deep teal:d sea glass:l coral:a kelp:m moonstone:m|.03 -.04 -.25|medium|teeming|
salt flat|place|snow:l tea rose:m lavender grey:d iceberg blue:a pearl:l|-.15 .14 0|soft|weightless|
ballroom|place|ivory:l old gold:a teal:d tea rose:m mahogany:d|.02 -.02 .2|medium|glittering|
workshop|place|kraft:m raw umber:d payne grey:d goldenrod:a oyster:l|-.08 -.04 .25|medium|practical|
nursery|place|naples yellow:m powder blue:d milk:l tea green:m melon:a|-.06 .12 .15|soft|gentle|
spa|place|sea glass:d oyster:l driftwood:m pale teal:m white:l plaster pink:a|-.2 .1 -.05|soft|restful|analogous
chalet|place|teak:d geranium:a snow:l loden:m toast:m|-.02 -.03 .3|medium|cosy|
log cabin|place|raw umber:d barn:a loden:d toast:m cream:l|-.04 -.1 .4|medium|sheltered|
swimming pool|place|pool:d capri blue:m white:l watermelon:a celeste:l naples yellow:m|.12 .1 -.15|medium|easy|
wood|material|oak:m walnut:d linen:l chestnut:m|-.05 0 .4|soft|grounded|
marble|material|alabaster:l dove grey:m charcoal:d warm grey:m brass:a|-.35 .08 0|medium|polished|
velvet|material|wine:d plum:m emerald:m gold:a blush:l|.1 -.15 .1|medium|sumptuous|
silk|material|champagne:l rose:m pearl:l wine:a|-.05 .06 .2|soft|fluid|
leather|material|cognac:d espresso:d camel:m bone:l|0 -.1 .5|medium|worn-in|
cotton|material|linen:l oatmeal:d flax:m stone:m|-.3 .08 .3|soft|plain|
wool|material|oatmeal:l heather:m charcoal:d camel:m|-.2 0 .2|soft|warm|
concrete|material|concrete:d graphite:d pale grey:l warm grey:m|-.4 0 -.05|medium|raw|
stone|material|stone:d pebble:m limestone:l basalt:d|-.3 0 .1|soft|grounded|
ceramic|material|porcelain:l wedgwood:d clay:a stone:m|-.1 .06 .1|soft|handmade|
glass|material|pale glass:l aqua:m silver:m petrol:d|-.1 .08 -.4|medium|clear|
steel|material|steel grey:d gunmetal:d silver:l cool grey:m|-.35 -.04 -.4|medium|precise|
metal|material|gunmetal:d steel grey:m silver:l brass:a|-.2 -.05 -.2|strong|hard-edged|
paper|material|parchment:l bone:l ink:d sepia:m|-.2 .08 .2|medium|plain|
gemstone|material|emerald:d sapphire:d ruby:a amethyst:m pearl:l|.15 -.1 0|strong|rich|
terrazzo|material|oyster:l ash rose:m sea glass:m goldenrod:a payne grey:d|-.1 .06 .05|medium|speckled|
rattan|material|toast:d straw:l raw sienna:a fern:m cream:l|-.06 .04 .45|soft|airy|analogous
corduroy|material|sorrel:d goldenrod:a loden:d mink:m bisque:l|-.06 -.06 .45|medium|worn-in|
lace|material|ivory:l soot:d lavender grey:m tea rose:m ash rose:a pearl:l|-.25 .1 .15|soft|delicate|
tweed|material|loden:d raw umber:d heather:m oyster:l rust:a|-.14 -.06 .2|medium|rugged|
chrome|material|chrome:l nickel:m jet:d iceberg blue:a aluminium:m|-.2 0 -.4|strong|gleaming|monochromatic
lacquer|material|lacquer:d soot:d gold:a venetian red:m bisque:l|.12 -.14 .3|strong|polished|analogous
kintsugi|material|chalk:l goldenrod:a payne grey:d sky grey:m wenge:d|-.1 0 .1|strong|mended|
opal|material|milk:l opaline:m tea rose:m lavender grey:m melon:a pewter blue:d|-.05 .12 -.05|soft|luminous|
oil slick|material|soot:d persian green:a mauveine:a smalt:m goldenrod:a pewter:l|.1 -.16 -.15|strong|iridescent|
suede|material|mink:d raw sienna:m cordovan:a bisque:l wenge:d|-.1 -.02 .35|soft|soft to the touch|analogous
tartan|material|phthalo green:d cardinal:a oxford blue:d goldenrod:a cream:l|.06 -.08 .1|strong|spirited|
batik|material|raw umber:d delft blue:d toast:m cream:l drab:a|-.04 -.04 .2|strong|handmade|
shibori|material|smalt:d delft blue:d pewter blue:m milk:l glaucous:a|.04 -.02 -.3|strong|handmade|monochromatic
cork|material|toast:d peat:d bisque:l kraft:m artichoke:a|-.1 .02 .4|soft|plain|analogous
mosaic|material|lapis lazuli:d gold:a cobalt teal:m terracotta:m limestone:l|.12 0 .1|strong|glittering|
tortoiseshell|material|peat:d amber:a russet:m indian yellow:m bisque:l|.04 -.1 .5|strong|glossy|analogous
1920s|era|near black:d old gold:a emerald:d ivory:l wine:m|.05 -.12 .2|strong|glamorous|
1930s|era|eau de nil:l burgundy:d brass:a slate blue:m cream:l|-.05 -.05 .1|medium|streamlined|
1940s|era|army green:d cardinal:a navy:d biscuit:l tobacco:m|-.05 -.06 .2|medium|utilitarian|
1950s|era|mint:d flamingo:m butter:l tomato:a turquoise:m white:l|.05 .08 .2|medium|optimistic|
1960s|era|tangerine:a sunflower:m turquoise:d hot pink:a chocolate:d white:l|.2 0 .3|strong|exuberant|
1970s|era|burnt orange:a mustard:m avocado:m chocolate:d cream:l rust:d|.02 -.02 .6|medium|nostalgic|analogous
1980s|era|hot pink:a cyan:a ultraviolet:d near black:d lemon:a pale grey:l|.3 0 -.1|strong|loud|
1990s|era|teal:d plum:d mustard:a denim:m brick:m pale grey:l|-.05 -.03 0|medium|offhand|
y2k|era|silver:l bubblegum:a ice blue:m lilac:m electric blue:a|.12 .1 -.3|medium|glossy|
victorian|era|bottle green:d oxblood:m old gold:a aubergine:d parchment:l|0 -.15 .2|strong|ornate|
medieval|era|iron:d madder:a woad:m old gold:a parchment:l|-.05 -.12 .1|strong|storied|
renaissance|era|umber:d lapis:a garnet:m old gold:a parchment:l|.05 -.1 .3|strong|painterly|
baroque|era|near black:d old gold:a garnet:m umber:d ivory:l|.05 -.18 .4|strong|dramatic|
rococo|era|shell pink:l duck egg:m old gold:a pale lavender:m ivory:l|-.05 .1 .1|soft|ornate|
retro|era|burnt orange:a mustard:m turquoise:m cream:l chocolate:d|.02 0 .35|medium|nostalgic|
vintage|era|sepia:m parchment:l old rose:m sage:m walnut:d|-.15 0 .3|soft|nostalgic|
ancient rome|era|rose madder:a travertine:l tyrian purple:d bronze:m goldenrod:m|.02 -.04 .25|strong|monumental|
belle epoque|era|absinthe:a plush:d rosewood:d tea rose:l old gold:m|.03 -.06 .25|strong|convivial|
regency|era|powder blue:m naples yellow:m white:l delft blue:d ash rose:a|-.1 .1 .05|soft|mannered|
cyberpunk|aesthetic|near black:d electric blue:a magenta:a ultraviolet:m midnight blue:d cyan:a pale grey:l|.35 -.18 -.3|strong|electric|free
scandinavian|aesthetic|linen:l oatmeal:d warm grey:m birch:l charcoal:m dusty blue:a|-.3 .08 .15|soft|calm, plain|monochromatic
cottagecore|aesthetic|cream:l sage:d dusty rose:a butter:l moss:m biscuit:m|-.05 .06 .25|soft|tender|
bauhaus|aesthetic|scarlet:a cobalt:d sunflower:a bone:l off black:d|.2 0 .05|strong|rational|triadic
brutalist|aesthetic|concrete:d basalt:d pale grey:l wet asphalt:d rust:a|-.35 -.06 -.05|strong|raw|
art deco|aesthetic|near black:d old gold:a bottle green:d ivory:l petrol:m|.05 -.12 .2|strong|glamorous|
art nouveau|aesthetic|olive:d peacock:d old gold:a blush:l plum:m|0 -.04 .15|medium|ornate|
vaporwave|aesthetic|bubblegum:a aqua:a lilac:m ultraviolet:d baby blue:l|.2 .05 -.15|medium|dreamy|
synthwave|aesthetic|near black:d hot pink:a ultraviolet:m tangerine:a cyan:a royal purple:d pale lavender:l|.35 -.15 0|strong|electric|
wabi sabi|aesthetic|stone:m clay:d mushroom grey:m rice:l charcoal:m lichen:m|-.3 0 .2|soft|humble|
dark academia|aesthetic|espresso:d hunter green:d tobacco:m parchment:l oxblood:a|-.05 -.18 .4|medium|studious|
light academia|aesthetic|parchment:l biscuit:m camel:m oak:d ivory:l|-.1 .08 .4|soft|studious|
gothic|aesthetic|near black:d oxblood:a aubergine:d pewter:m bone:l|.02 -.22 0|strong|solemn|
grunge|aesthetic|army green:d charcoal:d oxblood:a denim:m bone:l|-.2 -.1 0|medium|offhand|
punk|aesthetic|near black:d hot pink:a taxi:a white:l blood red:a|.3 -.05 .1|strong|defiant|
steampunk|aesthetic|bronze:d copper:a espresso:d verdigris:m parchment:l|.02 -.12 .4|medium|inventive|
minimalist|aesthetic|off white:d warm grey:m off black:m stone:m linen:l|-.35 .08 .05|medium|restrained|monochromatic
maximalist|aesthetic|emerald:d fuchsia:a marigold:a cobalt:d blush:l|.3 0 .1|strong|exuberant|
mid century|aesthetic|teak:d mustard:a teal:m burnt orange:a cream:l walnut:d|.02 0 .35|medium|optimistic|
industrial|aesthetic|iron:d concrete:m rust:a wet asphalt:d pale grey:l|-.2 -.08 0|medium|raw|
bohemian|aesthetic|terracotta:d marigold:a teal:m blush:l plum:m|.08 0 .35|medium|free-spirited|
rustic|aesthetic|oak:m clay:d moss:m linen:l umber:d|-.08 -.02 .4|soft|grounded|
farmhouse|aesthetic|milk:l oak:m sage:m iron:d barn:a|-.15 .06 .2|medium|homely|
coquette|aesthetic|ballet pink:l cherry:a ivory:l rose:m|.02 .1 .2|soft|flirtatious|
memphis|aesthetic|hot pink:a turquoise:d sunflower:a near black:d white:l cobalt:m|.35 .03 .1|strong|playful|
pop art|aesthetic|scarlet:a sunflower:a cobalt:d white:l near black:d|.35 .03 .1|strong|loud|triadic
psychedelic|aesthetic|tangerine:a fuchsia:a lime:a violet:d butter:l|.35 0 .2|strong|feverish|
futuristic|aesthetic|ice blue:l cool grey:m electric blue:a near black:d|.05 0 -.4|strong|precise|
solarpunk|aesthetic|fern:d sunflower:a lagoon:m cream:l verdigris:m|.1 .05 .15|medium|hopeful|
film noir|aesthetic|near black:d charcoal:d pale grey:l pewter:m oxblood:a|-.35 -.18 -.05|strong|tense|
zen|aesthetic|stone:d matcha:m rice:l charcoal:m bamboo:a|-.25 .04 .1|soft|still|
luxury|aesthetic|near black:d old gold:a ivory:l emerald:m|0 -.1 .15|strong|polished|
corporate|aesthetic|navy:d cool grey:m white:l azure:a|-.05 0 -.3|medium|composed|
coastal grandmother|aesthetic|linen:l dusty blue:m driftwood:d hydrangea:a|-.2 .08 .05|soft|easy|
old money|aesthetic|navy:d camel:m ivory:l racing green:d burgundy:a|-.08 -.04 .2|medium|reserved|
kawaii|aesthetic|bubblegum:a baby blue:m butter:l lilac:m milk:l|.05 .12 .1|soft|sweet|
fairytale|aesthetic|lilac:m forest green:d champagne:l rose:a dusk blue:d|.02 .02 0|medium|enchanted|
japandi|aesthetic|oyster:l wenge:d toast:m artichoke:m off white:l cedar:a|-.22 .04 .2|medium|calm, pared back|
frutiger aero|aesthetic|capri blue:d electric lime:a celeste:l white:l shamrock:m azure:m|.18 .12 -.25|medium|optimistic, glossy|analogous
dopamine decor|aesthetic|shocking pink:a mango:a capri blue:d shamrock:a bisque:l electric violet:m|.28 .08 .15|strong|exuberant|
quiet luxury|aesthetic|oyster:l camel:d mink:m oxford blue:d chalk:l cordovan:a|-.22 .04 .2|medium|understated|
western|aesthetic|sorrel:d denim:m bisque:l barn:a turquoise:a peat:d|.02 -.04 .35|medium|rugged|
mod|aesthetic|jet:d white:l safety orange:a smalt:a pale grey:l|.15 .02 0|strong|graphic|
de stijl|aesthetic|white:l jet:d smalt:d venetian red:a dandelion:a|.3 .04 0|strong|rational|triadic
ukiyo e|aesthetic|prussian blue:d papyrus:l pewter blue:m vermilion:a artichoke:m|-.02 .02 .05|medium|composed|complementary
impressionist|aesthetic|pewter blue:d african violet:m naples yellow:a tea green:l ash rose:m|.02 .08 0|soft|shimmering|
fauvist|aesthetic|venetian red:a cobalt teal:d mango:a smalt:d orchid:m jasmine:l|.3 .02 .1|strong|untamed|
biophilic|aesthetic|fern:d laurel green:m toast:m oyster:l amazon:d jasmine:a|-.04 .04 .12|soft|restorative|
cubist|aesthetic|raw umber:d nickel:m raw sienna:a soot:d oyster:l payne grey:m|-.2 -.06 .15|strong|analytical|
expressionist|aesthetic|prussian blue:d blood orange:a absinthe:a camellia:m soot:d jasmine:l|.2 -.06 .05|strong|raw|
arts and crafts|aesthetic|loden:d delft blue:m rust:a willow:m papyrus:l cordovan:m|-.04 -.06 .2|medium|handmade|
shabby chic|aesthetic|chalk:l tea rose:a laurel green:d sky grey:m ash rose:m ivory:l|-.16 .1 .12|soft|sweet|
french country|aesthetic|naples yellow:m glaucous:d cream:l artichoke:m barn:a|-.06 .06 .2|medium|homely|
preppy|aesthetic|oxford blue:d shamrock:a candyfloss:a white:l camel:m|.1 .04 .05|strong|spruce|
balletcore|aesthetic|ballet pink:l ash rose:a sky grey:m milk:l mink:d|-.14 .1 .15|soft|graceful|
goblincore|aesthetic|olive drab:d peat:d mushroom grey:m mustard:a terre verte:m oyster:l|-.04 -.08 .15|medium|earthy|
mermaidcore|aesthetic|moonstone:d african violet:m opaline:l melon:a persian green:m|.06 .06 -.15|medium|iridescent|
whimsigoth|aesthetic|damson:d goldenrod:a midnight blue:d bronze:m old lavender:m champagne:l|.03 -.14 .1|strong|mystical|
dolce vita|aesthetic|venetian red:a cream:l olive:m capri blue:m tobacco:d jasmine:a|.1 .02 .3|medium|convivial|
retrofuturist|aesthetic|safety orange:a moonstone:d cream:l cocoa:d chrome:m|.1 .02 .1|strong|optimistic|complementary
swiss design|aesthetic|venetian red:a white:l jet:d cool grey:m|.15 .06 0|strong|rational|
workwear|aesthetic|delft blue:d kraft:m loden:m safety orange:a oyster:l|-.04 -.04 .1|medium|hard-wearing|
rave|aesthetic|jet:d chartreuse:a shocking pink:a cyan:a han purple:d pale grey:l|.35 -.16 -.1|strong|feverish|free
pixel art|aesthetic|indigo:d shamrock:a blood orange:a candyfloss:m jasmine:l maya blue:m|.2 0 0|strong|playful|
risograph|aesthetic|neon coral:a cobalt teal:d paper white:l hansa yellow:m smalt:m|.18 .06 .05|medium|handmade|
blueprint|aesthetic|cyanotype:d smalt:m maya blue:a milk:l pewter blue:m|.05 -.04 -.45|strong|precise|monochromatic
polaroid|aesthetic|milk:l pale teal:m melon:m mink:d naples yellow:a|-.14 .06 .15|soft|nostalgic|
technicolour|aesthetic|geranium:a capri blue:d goldenrod:a shamrock:m bisque:l|.28 .02 .1|strong|larger than life|
lo fi|aesthetic|old lavender:d ash rose:m indigo:d melon:a lavender grey:l|-.06 -.02 .05|soft|unhurried|
candlelight|light|amber:a honey:a oxblood:m espresso:d champagne:l|.05 -.12 .6|strong|intimate|
lantern|light|amber:a vermilion:a ink:d champagne:l|.08 -.1 .5|strong|festive|
firelight|light|persimmon:a amber:a espresso:d garnet:m|.1 -.12 .7|strong|intimate|
fire|light|persimmon:a amber:a garnet:m near black:d cream:l|.2 -.08 .7|strong|fierce|
campfire|light|persimmon:a pine:d amber:a ink:d|.08 -.14 .4|strong|companionable|
streetlight|light|amber:a wet asphalt:d dusk blue:m|.05 -.12 .2|strong|nocturnal|
fireworks|light|midnight blue:d scarlet:a gold:a aqua:a pearl:l|.2 -.14 0|strong|celebratory|
firefly|light|phthalo green:d ink blue:d citron:a olive:m pale yellow:l|.05 -.16 .05|strong|enchanted|
stained glass|light|lapis lazuli:d ruby:a gamboge:a emerald:m near black:d pale yellow:l|.18 -.06 0|strong|reverent|
dappled light|light|sap green:d gooseberry:m jasmine:a tea green:l loden:d|.02 .02 .15|medium|sheltered|analogous
bioluminescent|light|near black:d deep teal:d aquamarine:a cyan:a ultraviolet:m pale glass:l|.15 -.18 -.5|strong|otherworldly|analogous
nostalgic|emotion|sepia:m dusty rose:m old gold:a parchment:l|-.12 0 .25|soft|nostalgic|
romantic|emotion|rose:d blush:l wine:a champagne:l|0 .02 .3|soft|romantic|
calm|emotion|dusty blue:d sage:m fog:l linen:l|-.25 .06 -.15|soft|calm|analogous
serene|emotion|sea glass:d glacier:l seafoam:m linen:l shell pink:a|-.22 .08 -.2|soft|serene|analogous
cosy|emotion|caramel:d cream:l brick:a chocolate:d oatmeal:m|-.05 -.03 .5|soft|cosy|
happy|emotion|sunflower:a coral:a sky blue:d butter:l|.18 .07 .3|medium|cheerful|
joy|emotion|marigold:a coral:a turquoise:d butter:l|.2 .06 .3|medium|joyful|
playful|emotion|coral:a turquoise:d sunflower:a blush:l|.2 .07 .2|medium|playful|
sad|emotion|slate blue:d cool grey:m storm blue:d fog:l|-.25 -.05 -.4|soft|sombre|
melancholy|emotion|old lavender:d storm blue:d heather:m fog:l ash rose:a|-.22 -.06 -.25|soft|wistful|
lonely|emotion|steel blue:d cool grey:m ink blue:d fog:l|-.25 -.06 -.35|soft|solitary|
angry|emotion|blood red:a near black:d vermilion:a iron:m|.2 -.12 .4|strong|fierce|
mysterious|emotion|aubergine:d ink:d petrol:m amethyst:a fog:l|0 -.18 -.15|strong|mysterious|
dramatic|emotion|near black:d garnet:a ivory:l|.08 -.12 0|strong|dramatic|
energetic|emotion|persimmon:a cobalt:d sunflower:a white:l|.28 .03 .2|strong|energetic|
elegant|emotion|ink:d champagne:a pearl:l warm grey:m|-.12 -.04 .05|strong|elegant|
luxurious|emotion|aubergine:d old gold:a ivory:l emerald:m|.05 -.12 .15|strong|sumptuous|
dreamy|emotion|pale lavender:l blush:l periwinkle:m thistle:m|-.1 .08 0|soft|dreamy|
whimsical|emotion|lilac:m mint:m peach:a periwinkle:d|.05 .08 .05|soft|whimsical|
hopeful|emotion|apricot:a sky blue:m butter:l sage:m|.02 .08 .15|soft|hopeful|
brave|emotion|scarlet:a navy:d marigold:a white:l|.18 0 .1|strong|bold|
tender|emotion|blush:l peach:m dusty rose:m cream:l|-.1 .08 .3|soft|tender|
sensual|emotion|wine:d rose:a espresso:d blush:l|.05 -.1 .35|medium|sensual|
eerie|emotion|ink:d verdigris:a bone:l pewter:m|-.1 -.15 -.2|strong|eerie|
wild|emotion|moss:d rust:a ochre:m bone:l|.08 -.03 .2|medium|untamed|
honest|emotion|linen:l indigo:d clay:a|-.1 .04 .1|medium|plain|
innocent|emotion|milk:l baby pink:m baby blue:m|-.1 .12 .05|soft|tender|
bittersweet|emotion|cocoa:d blood orange:a ash rose:m bisque:l old lavender:m|-.05 -.04 .15|medium|bittersweet|
yearning|emotion|oxford blue:d glaucous:m tea rose:l rhubarb:a|-.04 -.04 -.05|medium|longing|
heartbreak|emotion|blackberry:d amaranth:a lavender grey:m ash rose:m mist:l|0 -.08 -.15|strong|aching|
grief|emotion|soot:d slate:d nickel:m old lavender:a lavender grey:l|-.4 -.16 -.3|medium|mourning|
grateful|emotion|toast:d goldenrod:a laurel green:m bisque:l marsala:m|-.04 .04 .35|soft|thankful|
content|emotion|asparagus:d naples yellow:l melon:a oyster:l|-.1 .08 .2|soft|settled|
curious|emotion|moonstone:d goldenrod:a african violet:m tea green:l|.1 .04 0|medium|inquisitive|
confident|emotion|lipstick red:d soot:d camel:m ivory:l old gold:a|.1 -.06 .2|strong|assured|
rebellious|emotion|soot:d acid green:a denim:m blood orange:a bone:l|.15 -.12 0|strong|defiant|
adventurous|emotion|petrol:d safety orange:a khaki:m sky grey:l loden:d|.08 -.02 .05|strong|daring|
euphoric|emotion|cyan:d shocking pink:a mango:a candyfloss:m jasmine:l ultraviolet:d|.3 .12 .1|strong|elated|
blissful|emotion|celeste:m jasmine:l melon:a milk:l maya blue:d|-.02 .14 .05|soft|floating|
anxious|emotion|citron:a payne grey:d wet asphalt:d pale grey:l nickel:m|-.05 -.08 -.15|strong|uneasy|
restless|emotion|storm blue:d cayenne:a drab:m ash:l deep teal:d|.04 -.04 0|medium|unsettled|
vulnerable|emotion|tea rose:l old lavender:d geranium:a lavender grey:m milk:l|-.12 .08 .05|soft|exposed|
shy|emotion|putty:d tea rose:a sky grey:m milk:l thistle:m|-.25 .1 0|soft|reserved|
proud|emotion|smalt:d gamboge:a claret:m white:l|.12 -.04 .1|strong|stately|
jealous|emotion|phthalo green:d acid green:a malachite:m pale yellow:l soot:d|.12 -.12 -.05|strong|envious|analogous
sleepy|emotion|dusk blue:d lavender grey:m glaucous:m bisque:l|-.2 0 0|soft|drowsy|
grounded|emotion|peat:d raw umber:m artichoke:m adobe:a oyster:l|-.1 -.06 .3|medium|steady|
empowered|emotion|beetroot:d safety orange:a african violet:m ivory:l|.15 -.02 .15|strong|unshaken|
mischievous|emotion|grape:d absinthe:a mango:a lavender grey:l|.18 -.02 0|strong|impish|
awestruck|emotion|phthalo blue:d lapis lazuli:m champagne:a lavender grey:m celeste:l|0 -.12 -.3|strong|awed|
homesick|emotion|wedgwood:d barn:a toast:m sky grey:l artichoke:m|-.1 .02 .1|medium|homesick|
optimistic|emotion|dandelion:a maya blue:d asparagus:m white:l|.1 .1 .1|medium|bright|
meditative|emotion|eucalyptus:m payne grey:d oyster:l cedar:a|-.2 .02 .02|soft|inward|
spiritual|emotion|damson:d saffron:a lavender grey:l glaucous:m ivory:l|0 -.02 .05|strong|reverent|
surreal|emotion|moonstone:m guava:a olive drab:d naples yellow:m lavender grey:l soot:d|.1 .02 0|strong|uncanny|
hypnotic|emotion|han purple:d persian green:a near black:d mauveine:m lavender:l|.15 -.14 -.15|strong|trancelike|
decadent|emotion|tyrian purple:d absinthe:a cordovan:m brass:m champagne:l|.04 -.12 .25|strong|indulgent|
austere|emotion|jet:d chalk:l aluminium:m iron:d slate:a|-.6 0 -.1|strong|severe|monochromatic
cheeky|emotion|candyfloss:d geranium:a lime:a white:l|.12 .1 .1|medium|impudent|
carefree|emotion|pool:d watermelon:a straw:m white:l|.08 .12 .15|soft|breezy|
triumphant|emotion|goldenrod:d cardinal:a laurel green:m ivory:l maroon:d|.12 -.02 .25|strong|victorious|
secretive|emotion|phthalo green:d peat:d rose taupe:a mink:m putty:l|-.1 -.16 0|medium|veiled|
chaotic|emotion|venetian red:a acid green:a soot:d capri blue:a safety orange:m mauveine:d white:l|.25 0 0|strong|disordered|free
focused|emotion|white:l tarmac:d aluminium:m capri blue:a sky grey:l|-.05 .04 -.2|strong|clear|
healing|emotion|cambridge blue:d tea green:l plaster pink:a milk:l|-.08 .1 .05|soft|restorative|
resilient|emotion|terre verte:d payne grey:d copper:a limestone:l|-.06 -.06 .1|medium|enduring|
solitude|emotion|spruce:d driftwood:m mist:l indian yellow:a|-.16 -.04 -.05|medium|solitary|
wanderlust|emotion|raw sienna:d moonstone:a indigo:d jasmine:l rose madder:a|.08 .02 .2|medium|roaming|
passionate|emotion|venetian red:d camellia:a blackberry:d melon:m tea rose:l|.18 -.06 .25|strong|ardent|analogous
weary|emotion|mink:d nickel:m putty:l rose taupe:a wenge:d|-.28 -.06 .02|soft|worn|
fearful|emotion|near black:d prussian blue:d venetian red:a sky grey:l nickel:m|-.06 -.2 -.3|strong|dread|
relieved|emotion|maya blue:m sky grey:l laurel green:d naples yellow:a|-.1 .1 -.1|soft|released|
glamorous|emotion|plush:d jet:d rose gold:m champagne:l cerise:a|.08 -.08 .15|strong|glamorous|
aloof|emotion|payne grey:d iceberg blue:a aluminium:m pale lavender:l glacier:l|-.22 .04 -.5|medium|distant|analogous
coffee|food|espresso:d roast:d latte:m cream:l caramel:a|-.05 -.05 .5|medium|cosy|
tea|food|honey:a matcha:m cream:l tobacco:d|-.08 .02 .3|soft|unhurried|
berry|food|raspberry:a mulberry:d plum:d blush:l|.12 -.05 .1|medium|ripe|
citrus|food|lemon:m tangerine:a lime:a white:l fern:d|.25 .08 .2|medium|zesty|
fig|food|aubergine:d mulberry:a sage:m biscuit:l|-.02 -.08 .1|medium|ripe|
spice|food|paprika:d turmeric:a cinnamon:m cumin:m cream:l|.12 -.02 .6|medium|warming|analogous
ice cream|food|strawberry:a pistachio:m vanilla:l peach:m cocoa:d|.02 .1 .2|soft|sweet|
candy|food|bubblegum:a aqua:m lemon:m lilac:m white:l|.22 .1 .1|medium|sweet|
macaron|food|blush:m pistachio:m lilac:m vanilla:l raspberry:a|-.02 .1 .1|soft|sweet|
whisky|food|amber:a cognac:d espresso:d parchment:l|.05 -.1 .6|medium|mellow|
cocktail|food|persimmon:a flamingo:a deep teal:d champagne:l|.18 0 .1|strong|lively|
bread|food|biscuit:m caramel:d linen:l toffee:m|-.05 .04 .5|soft|homely|
lemonade|food|lemon:a jasmine:m white:l mint:m candyfloss:a asparagus:d|.1 .12 .1|soft|zesty|
chai|food|raw sienna:d cinnamon:d bisque:l toast:m brick:a|-.02 -.02 .55|medium|warming|analogous
mulled wine|food|claret:d blood orange:a cinnamon:m cream:l blackberry:d|.06 -.12 .4|strong|warming|
aperitivo|food|blood orange:a mango:m olive:d champagne:l melon:m|.16 .04 .4|medium|convivial|analogous
blueberry|food|blueberry:d bluebell:a blackberry:d lavender grey:l asparagus:m|.02 -.04 -.25|medium|ripe|
brunch|food|egg yolk:a avocado:d grapefruit:a white:l toast:m|.06 .08 .3|medium|easy|
sushi|food|salmon:a nori:d rice:l pickled ginger:m gooseberry:a|.02 .02 .05|strong|neat|
ramen|food|raw sienna:d egg yolk:a nori:d cream:l geranium:a|.04 -.04 .4|medium|warming|
sorbet|food|mango:d raspberry:a melon:m tea green:m milk:l|.14 .12 .1|soft|sweet|
honeycomb|food|honey:d gamboge:a cream:l raw umber:d jasmine:m|.06 .02 .6|medium|golden|analogous
gingerbread|food|ginger:d cinnamon:d white:l geranium:a toast:m|0 -.02 .5|medium|homely|
marmalade|food|gamboge:d burnt orange:a cream:l toast:m delft blue:m|.1 .04 .45|medium|bright|complementary
tiramisu|food|espresso:d cocoa:m cream:l mink:m toast:a|-.08 -.02 .4|strong|indulgent|analogous
bubble tea|food|ube:m toast:d soot:d milk:l tea green:m candyfloss:a|0 .06 .1|medium|sweet|
martini|food|aluminium:m pale glass:l olive drab:a soot:d celeste:l|-.12 -.02 -.2|strong|dry|
stone fruit|food|nectarine:d damson:d jasmine:l rhubarb:a asparagus:m|.06 .02 .3|medium|ripe|
heirloom tomato|food|tomato:a goldenrod:m olive drab:d claret:m cream:l|.1 0 .35|medium|ripe|
margarita|food|lime:a tea green:l cobalt teal:d guava:a white:l|.14 .08 0|medium|zesty|
birthday cake|food|candyfloss:d capri blue:a jasmine:m milk:l geranium:a|.12 .12 .1|medium|celebratory|
liquorice|food|jet:d candyfloss:a soot:d jasmine:m aqua:a milk:l|.1 -.06 0|strong|playful|
turkish delight|food|tea rose:l camellia:a gooseberry:m rosewood:d bisque:l|.02 .06 .15|soft|sweet|
flower|plant|peony:a blush:l fern:m lilac:m cream:l|.05 .05 .1|medium|tender|
wildflower|plant|poppy:a cornflower:a marigold:a sage:d cream:l|.12 .05 .1|medium|untamed|
lavender field|plant|lavender:d violet:m wheat:l sage:m|.03 .03 -.1|soft|calm|
cherry blossom|plant|carnation:d shell pink:l bark:d sky blue:m|-.02 .08 .1|soft|fleeting|
tulip|plant|coral:a lemon:m fern:d lilac:m white:l|.15 .05 .1|medium|fresh|
succulent|plant|eucalyptus:d dusty rose:a sage:m sand:l spruce:d|-.1 .03 0|soft|calm|
cactus|plant|juniper:d sand:l hot pink:a sage:m clay:m|0 .02 .2|medium|dry|
leaf|plant|fern:d basil:m pistachio:l forest green:d|.02 -.03 0|medium|lush|analogous
herb|plant|basil:d sage:m linen:l thistle:a|-.08 .02 0|soft|fresh|
mushroom|plant|mushroom grey:m umber:d bone:l clay:a|-.2 -.02 .3|soft|earthy|
wheat field|plant|wheat:d honey:a sky blue:m umber:d|0 .04 .4|medium|open|
olive grove|plant|olive drab:d artichoke:m silver leaf:l adobe:a stone:m|-.08 .02 .2|medium|sunbaked|analogous
hedgerow|plant|loden:d blackberry:d geranium:a asparagus:m chalk:l|0 -.06 .05|medium|rambling|
bluebell wood|plant|sap green:d bluebell:a african violet:m tea green:l bark:d|.04 0 -.1|medium|enchanted|
jacaranda|plant|jacaranda:d african violet:a sap green:m sky grey:l tarmac:d|.04 .03 -.1|medium|fleeting|
magnolia|plant|magnolia:l orchid pink:m camellia:a bark:d laurel green:m|-.04 .08 .1|soft|graceful|
hydrangea|plant|hydrangea:d african violet:m tea green:l candyfloss:m reseda:d|0 .06 -.1|soft|abundant|
houseplant|plant|amazon:d terracotta:a tea green:m milk:l fern:m|0 .02 .1|medium|tended|
bamboo|plant|bamboo:d sap green:d willow:m oyster:l soot:a|-.02 0 .05|medium|upright|analogous
seaweed|plant|kelp:d persian green:m peat:d sea glass:l russet:a|-.02 -.08 -.05|medium|salt-aired|
ivy|plant|ivy:d phthalo green:d laurel green:m brick:a limestone:l|-.04 -.08 .05|medium|clinging|
pampas grass|plant|pampas:d bisque:l ash rose:a mink:m chalk:l|-.18 .08 .3|soft|feathery|analogous
dried flower|plant|dried rose:d drab:m papyrus:l rose taupe:m rust:a|-.14 0 .3|soft|brittle|
lotus|plant|lotus pink:a amazon:d jasmine:m pale teal:m white:l|.02 .05 .05|medium|still|
protea|plant|camellia:a reseda:d tea rose:l oyster:m wenge:d|0 .02 .1|medium|sculptural|
lemon grove|plant|lemon:a sap green:d white:l glaucous:m gooseberry:m|.1 .06 .15|medium|zesty|
maple|plant|blood orange:a sangria:d goldenrod:m bark:d bisque:l|.14 -.04 .45|strong|blazing|analogous
birch|plant|chalk:l tarmac:d gooseberry:a sky grey:m straw:m|-.12 .08 .05|strong|slender|
wedding|occasion|ivory:l tea rose:m laurel green:m champagne:d rose gold:a reseda:d|-.1 .1 .2|soft|tender|
party|occasion|capri blue:d shocking pink:a goldenrod:a mauveine:m milk:l|.2 .04 .1|strong|festive|
carnival|occasion|geranium:a dandelion:a phthalo blue:d shamrock:a mauveine:d bisque:l|.3 .02 .1|strong|exuberant|
mardi gras|occasion|royal purple:d shamrock:a gamboge:a soot:d lavender grey:l|.2 -.06 .05|strong|exuberant|triadic
festival|occasion|safety orange:a persian green:d orchid:m jasmine:l denim:m|.16 .04 .2|strong|free-spirited|
picnic|occasion|geranium:a white:l asparagus:d straw:m maya blue:m|.06 .08 .15|medium|easy|
masquerade|occasion|damson:d old gold:a phthalo green:d oyster:l amaranth:a|.06 -.16 .1|strong|secretive, festive|
diwali|occasion|marigold:a rose madder:a indigo:d damson:d amber:m jasmine:l|.16 -.08 .4|strong|festive, luminous|
holi|occasion|shocking pink:a dandelion:a cobalt teal:a han purple:d white:l mango:m|.3 .1 .1|strong|joyful|
eid|occasion|persian green:d gold:a ivory:l oxford blue:d sea glass:m|.04 0 .05|strong|festive, graceful|
lunar new year|occasion|venetian red:d gold:a lacquer:d orchid pink:m bisque:l|.16 -.04 .4|strong|festive, auspicious|analogous
hanukkah|occasion|lapis lazuli:d smalt:d silver:m white:l amber:a|.04 0 -.2|strong|festive, luminous|complementary
easter|occasion|jasmine:m lilac:m tea green:d sky blue:m white:l daffodil:a|-.02 .12 .1|soft|fresh|
valentine|occasion|rose madder:a candyfloss:m sangria:d tea rose:l chalk:l|.12 .04 .2|medium|romantic|analogous
day of the dead|occasion|marigold:a rosa mexicano:a soot:d mauveine:m jasmine:l cobalt teal:a|.2 -.08 .2|strong|festive, remembering|
new year|occasion|oxford blue:d goldenrod:a champagne:l aluminium:m white:l|.04 -.1 .05|strong|glittering|
jazz|music|prussian blue:d brass:a soot:d cordovan:m oyster:l|.04 -.16 .1|strong|smoky, loose|
techno|music|jet:d acid green:a nickel:m tarmac:d pale grey:l|0 -.15 -.2|strong|relentless|
disco|music|mauveine:d goldenrod:a shocking pink:a chrome:l soot:d mango:a|.22 -.04 .15|strong|glittering|
folk|music|madder:a delft blue:d goldenrod:m artichoke:m papyrus:l|.02 .02 .2|medium|homespun|
opera|music|sangria:d old gold:a soot:d tea rose:l damson:m|.08 -.16 .2|strong|dramatic|
classical|music|ivory:l raw umber:d goldenrod:a pewter blue:m soot:d|-.1 .02 .15|medium|composed|
reggae|music|shamrock:d dandelion:a venetian red:a soot:d cream:l|.15 0 .2|strong|sunny, unhurried|
bossa nova|music|cobalt teal:m toast:d jasmine:l guava:a olive drab:d|.04 .04 .2|soft|easy|
shoegaze|music|orchid:m ash rose:d african violet:m sky grey:l rose madder:a|-.02 .06 0|soft|blurred|analogous
ambient|music|pale teal:d lavender grey:m sky grey:l tea green:m glaucous:a pewter blue:d|-.16 .1 -.2|soft|weightless|analogous
soul|music|beetroot:d goldenrod:a sorrel:m peat:d bisque:l|.06 -.08 .35|medium|heartfelt|
funk|music|safety orange:a beetroot:a olive drab:d jasmine:l cocoa:d|.18 -.02 .35|strong|swaggering|
hip hop|music|soot:d gold:a geranium:a denim:m white:l|.1 -.06 .05|strong|assured|
dream pop|music|ube:d candyfloss:m celeste:l pale teal:m melon:a|.02 .1 -.05|soft|dreamy|
flamenco|music|venetian red:d soot:d mango:a white:l damson:m|.18 -.08 .3|strong|ardent|
tango|music|sangria:d jet:d bisque:l rose taupe:m geranium:a|.1 -.16 .2|strong|sensual|analogous
heavy metal|music|jet:d nickel:m falu red:a chrome:l mink:m iron:d|-.04 -.18 -.1|strong|thunderous|
country music|music|denim:d toast:m goldenrod:a cream:l sorrel:d|-.02 .02 .3|medium|homespun|
k pop|music|candyfloss:m han purple:d celeste:l chartreuse:a maya blue:m|.2 .1 -.1|medium|glossy|
rock and roll|music|geranium:a soot:d aluminium:m cream:l denim:m|.1 -.1 .1|strong|defiant|
afrobeat|music|shamrock:a gamboge:a falu red:d smalt:d bisque:l|.18 -.02 .3|strong|driving|
fox|animal|fox:d peat:d cream:l loden:m mango:a|.04 -.04 .4|strong|sly|
kingfisher|animal|kingfisher blue:d capri blue:m fox:a chalk:l reseda:d|.12 0 -.1|strong|darting|complementary
tiger|animal|safety orange:a soot:d cream:l indian yellow:m olive drab:m|.14 -.06 .45|strong|fierce|
koi|animal|blood orange:a pearl:l payne grey:d amazon:m ink:d|.06 -.02 .05|strong|gliding|complementary
jellyfish|animal|han purple:d candyfloss:a phthalo blue:d lavender:m celeste:l|.06 -.06 -.25|medium|floating|analogous
magpie|animal|jet:d white:l petrol:a delft blue:m aluminium:m|-.06 -.04 -.2|strong|sharp|
parrot|animal|shamrock:d geranium:a capri blue:a dandelion:a tea green:l|.28 .02 .1|strong|loud|
butterfly|animal|safety orange:a soot:d maya blue:m jasmine:l african violet:m|.1 .06 .1|medium|fluttering|
beetle|animal|phthalo green:d persian green:a bronze:m soot:d gooseberry:l|.06 -.12 -.05|strong|iridescent|analogous
swan|animal|white:l pale teal:d sky grey:m blood orange:a tarmac:d|-.16 .1 -.15|medium|graceful|
raven|animal|jet:d delft blue:m damson:m nickel:m sky grey:l|-.06 -.2 -.25|strong|watchful|
leopard|animal|indian yellow:d peat:d bisque:l raw sienna:m soot:a|.02 -.02 .45|strong|prowling|analogous
moth|animal|mink:d oyster:l rose taupe:m drab:m plaster pink:a|-.18 .02 .2|soft|nocturnal|
bee|animal|gamboge:a soot:d jasmine:l raw umber:m bluebell:m|.1 0 .35|strong|busy|
whale|animal|payne grey:d phthalo blue:d glaucous:m sky grey:l pale teal:a|-.08 -.1 -.4|medium|vast|analogous
hummingbird|animal|persian green:d camellia:a shamrock:m jasmine:l ink violet:d|.16 .02 -.05|strong|darting|
octopus|animal|marsala:d deep teal:d guava:a ash rose:m sea glass:l|.04 -.06 0|medium|shifting|
owl|animal|raw umber:d oyster:l gamboge:a mink:m tarmac:d|-.08 -.06 .15|strong|watchful|
wolf|animal|nickel:d oyster:l tarmac:d amber:a sky grey:m|-.14 -.06 -.15|strong|watchful|
tree frog|animal|lime:a geranium:a jungle green:d capri blue:m tea green:l|.2 0 .05|strong|alert|
"""

_ALIASES = dict(pair.strip().split(">") for pair in """
gray>grey; fall>autumn; noon>midday; night time>night; nighttime>night; nocturnal>night; eve>evening; sundown>sunset;
nightfall>dusk; daybreak>dawn; drizzle>rain; mist>fog; ice>frost; frozen>frost; wintry>winter; autumnal>autumn;
northern lights>aurora; star>starry; moon>moonlight; moonlit>moonlight; sunlight>sun; sunlit>sun; sunshine>sun;
sundrenched>sun; snowfall>snow; old european city>european city; european town>european city; european>european city;
europe>european city; prague>european city; vienna>european city; italy>tuscany; italian>tuscany;
provence>lavender field; greek>greece; santorini>greece; moroccan>morocco; marrakech>morocco; japanese>japan; urban>city;
street>city; downtown>city; town>city; nyc>new york; manhattan>new york; seaside>coast; coastal>coast; shore>coast;
nautical>harbour; harbor>harbour; maritime>harbour; oceanic>ocean; woods>forest; woodsy>woodland; dune>desert;
floral>flower; bloom>flower; blossom>cherry blossom; sakura>cherry blossom; plant>leaf; foliage>leaf; leafy>leaf;
greenery>leaf; botany>botanical; botanic>botanical; botanical garden>botanical; botanic garden>botanical;
conservatory>greenhouse; rural>countryside; farm>farmhouse; cosmic>space; cosmos>galaxy; nebula>galaxy; wooden>wood;
timber>wood; 20s>1920s; 30s>1930s; 40s>1940s; 50s>1950s; 60s>1960s; 70s>1970s; 80s>1980s; 90s>1990s; twenties>1920s;
fifties>1950s; sixties>1960s; seventies>1970s; eighties>1980s; nineties>1990s; 2000s>y2k; cyber punk>cyberpunk;
scandi>scandinavian; nordic>scandinavian; danish>scandinavian; hygge>cosy; deco>art deco; brutalism>brutalist;
minimal>minimalist; minimalism>minimalist; maximalism>maximalist; midcentury>mid century; mid century modern>mid century;
boho>bohemian; futurist>futuristic; future>futuristic; sci fi>futuristic; goth>gothic; outrun>synthwave;
noir>film noir; luxe>luxury; opulent>luxurious; lavish>luxurious; candle>candlelight; candlelit>candlelight;
lamplight>candlelight; fireplace>firelight; flame>fire; ember>firelight; fairy light>lantern; cozy>cosy; nostalgia>nostalgic;
wistful>melancholy; melancholic>melancholy; moody>mysterious; gloomy>sad; romance>romantic; tranquil>serene; peaceful>serene;
relaxing>calm; relaxed>calm; soothing>calm; quiet>calm; cheerful>happy; joyful>joy; fun>playful; dream>dreamy;
ethereal>dreamy; magical>whimsical; enchanted>fairytale; fairy tale>fairytale; spooky>eerie; haunted>eerie;
sophisticated>elegant; refined>elegant; elegance>elegant; energy>energetic; lively>energetic; 
seductive>sensual; intimate>candlelight; delicate>tender; gentle>tender; fierce>fire; cappuccino>coffee; bakery>bread;
spicy>spice; gelato>ice cream; bourbon>whisky; whiskey>whisky; pub>bar; speakeasy>bar; cathedral>church;
bookshop>library; academic>library; gallery>museum; theater>theatre; stage>theatre; earthy tone>earth tone; earth>earth tone;
earthy colour>earth tone; jewel>jewel tone; monochromatic>monochrome; black and white>monochrome; greyscale>monochrome;
multicolour>rainbow; colourful>rainbow; nude>neutral; neon sign>neon light; bright red>scarlet; dark green>bottle green;
dark blue>navy; light blue>sky blue; light green>pistachio; light pink>baby pink; light purple>lilac; dark red>oxblood;
dark purple>aubergine; light yellow>pale yellow; light brown>tan; silver grey>silver; off-white>off white; rosy>rose;
rosey>rose; coffee coloured>coffee brown; bubblegum pink>bubblegum; coral pink>coral; teal green>teal; teal blue>teal;
paynes grey>payne grey; lapis>lapis lazuli; aluminum>aluminium; cotton candy>candyfloss; sunbleached>sun bleached;
sunbaked>sun baked; sunkissed>sun kissed; somber>sombre; oxidized>oxidised; acid>acidic; shimmery>shimmering;
sparkly>sparkling; haze>hazy; velveteen>velvet; bittersweetness>bittersweet; longing>yearning; yearn>yearning;
ache>yearning; pining>yearning; unrequited>yearning; saudade>yearning; heartbroken>heartbreak; heartache>heartbreak;
broken hearted>heartbreak; breakup>heartbreak; grieving>grief; mourning>grief; bereaved>grief; bereavement>grief;
loss>grief; despair>grief; sorrow>sad; sorrowful>sad; sadness>sad; unhappy>sad; blue mood>sad; feeling blue>sad;
tearful>sad; gratitude>grateful; thankful>grateful; thankfulness>grateful; appreciative>grateful; contented>content;
contentment>content; satisfied>content; at ease>content; comfortable>content; curiosity>curious; inquisitive>curious;
intrigued>curious; wonder>awestruck; wondrous>awestruck; awe>awestruck; amazed>awestruck; astonished>awestruck;
breathtaking>awestruck; sublime>awestruck; confidence>confident; assured>confident; self assured>confident;
poised>confident; ambitious>confident; ambition>confident; rebellion>rebellious; rebel>rebellious; defiant>rebellious;
defiance>rebellious; anarchic>punk; adventure>adventurous; daring>adventurous; intrepid>adventurous; euphoria>euphoric;
ecstatic>euphoric; ecstasy>euphoric; elated>euphoric; elation>euphoric; thrilled>euphoric; exhilarated>euphoric;
exhilarating>euphoric; excited>energetic; excitement>energetic; energised>energetic; dynamic>energetic; bliss>blissful;
heavenly>blissful; floaty>blissful; anxiety>anxious; nervous>anxious; worried>anxious; uneasy>anxious; unease>anxious;
stressed>anxious; tense>anxious; tension>anxious; paranoid>anxious; restlessness>restless; agitated>restless;
impatient>restless; unsettled>restless; fidgety>restless; vulnerability>vulnerable; fragile>vulnerable;
raw emotion>vulnerable; shyness>shy; timid>shy; bashful>shy; coy>shy; introverted>shy; introvert>shy; pride>proud;
pride flag>rainbow; pride parade>rainbow; pride month>rainbow; regal>proud; majestic>proud; noble>proud; stately>proud;
royal>proud; jealousy>jealous; envy>jealous; envious>jealous; sleep>sleepy; drowsy>sleepy; dozy>sleepy; lullaby>sleepy;
bedtime>sleepy; tired>weary; exhausted>weary; weariness>weary; burnt out>weary; burned out>weary; worn out>weary;
steady>grounded; rooted>grounded; secure>grounded; empowering>empowered; empowerment>empowered; powerful>empowered;
strong willed>empowered; feminist>empowered; mischief>mischievous; impish>mischievous; naughty>mischievous;
devilish>mischievous; homesickness>homesick; optimism>optimistic; hope>hopeful; uplifting>optimistic; upbeat>optimistic;
positive>optimistic; meditation>meditative; contemplative>meditative; contemplation>meditative; reflective>meditative;
pensive>meditative; introspective>meditative; mindful>meditative; mindfulness>meditative; prayerful>spiritual;
spirituality>spiritual; sacred>spiritual; holy>spiritual; divine>spiritual; mystical>spiritual; mystic>spiritual;
reverent>spiritual; surrealist>surreal; surrealism>surreal; uncanny>surreal; trippy>psychedelic; hypnosis>hypnotic;
trance>hypnotic; mesmerising>hypnotic; mesmerizing>hypnotic; decadence>decadent; indulgent>decadent; hedonistic>decadent;
debauched>decadent; austerity>austere; severe>austere; stoic>austere; ascetic>austere; spartan>austere; strict>austere;
saucy>cheeky; irreverent>cheeky; silly>cheeky; goofy>cheeky; light hearted>carefree; lighthearted>carefree;
breezy>carefree; easygoing>carefree; laid back>carefree; triumph>triumphant; victorious>triumphant; victory>triumphant;
invincible>triumphant; heroic>triumphant; secret>secretive; hidden>secretive; clandestine>secretive; furtive>secretive;
chaos>chaotic; frantic>chaotic; frenzied>chaotic; overwhelmed>chaotic; overwhelming>chaotic; messy>chaotic;
concentrated>focused; concentration>focused; determined>focused; disciplined>focused; productive>focused; heal>healing;
restorative>healing; nurturing>healing; nourishing>healing; recovery>healing; recovering>healing; resilience>resilient;
enduring>resilient; tough>resilient; hardy>resilient; perseverance>resilient; solitary>solitude; alone>solitude;
secluded>solitude; remote>solitude; loneliness>lonely; isolated>lonely; isolation>lonely; abandoned>lonely;
wandering>wanderlust; nomadic>wanderlust; nomad>wanderlust; road trip>wanderlust; travel>wanderlust; passion>passionate;
ardent>passionate; fervent>passionate; desire>passionate; lust>passionate; fear>fearful; afraid>fearful; scared>fearful;
frightened>fearful; terrified>fearful; dread>fearful; horror>fearful; nightmare>fearful; relief>relieved;
unburdened>relieved; exhale>relieved; glamour>glamorous; glam>glamorous; glitzy>glamorous; detached>aloof; haughty>aloof;
brooding>mysterious; mystery>mysterious; enigmatic>mysterious; intriguing>mysterious; sultry>sensual; sexy>sensual;
love>romantic; loving>romantic; in love>romantic; lovesick>yearning; smitten>romantic; affection>tender;
affectionate>tender; caring>tender; kindness>tender; compassion>tender; compassionate>tender; sweetness>tender;
sentimental>nostalgic; memories>nostalgic; memory>nostalgic; childhood>nostalgic; reminiscent>nostalgic; serenity>serene;
peace>serene; stillness>serene; placid>serene; calming>calm; calmness>calm; gloom>sad; glum>sad; depressed>sad;
miserable>sad; downcast>sad; happiness>happy; smiling>happy; delighted>joy; delight>joy; joyous>joy; jubilant>joy;
merry>joy; anger>angry; furious>angry; fury>angry; rage>angry; wrath>angry; aggressive>angry; courage>brave;
courageous>brave; fearless>brave; heroism>brave; drama>dramatic; theatrical>theatre; sincere>honest; humble>honest;
humility>honest; purity>innocent; naive>innocent; snug>cosy; homely>cosy; homey>cosy; inviting>cosy; welcoming>cosy;
comforting>cosy; untamed>wild; feral>wild; reverie>dreamy; otherworldly>surreal; fantastical>fairytale; fantasy>fairytale;
whimsy>whimsical; quirky>whimsical; creepy>eerie; sinister>eerie; ominous>eerie; flirty>coquette; flirtatious>coquette;
festive>party; celebratory>party; celebration>party; lamps at dusk>blue hour; magic hour>golden hour; last light>dusk;
early morning>first light; before dawn>first light; crack of dawn>first light; after midnight>small hours;
insomnia>small hours; sleepless>small hours; 3am>small hours; 4am>small hours; end of summer>late summer;
indian summer>late summer; midsummer>solstice; winter solstice>solstice; summer solstice>solstice;
harvest festival>harvest; harvest time>harvest; early spring>thaw; snowmelt>thaw; springtime>spring; summertime>summer;
wintertime>winter; rainy season>monsoon; downpour>monsoon; hurricane>storm; typhoon>storm; tornado>storm; tempest>storm;
lightning>thunder; hail>frost; blizzard>snow; sandstorm>sahara; heat wave>heatwave; sweltering>heatwave; humid>bayou;
arid>drought; parched>drought; wet earth>petrichor; damp earth>petrichor; after rain>petrichor; breeze>wind; gale>wind;
starlight>starry; starlit>starry; full moon>moonlight; milky way>galaxy; constellation>starry; sunbeam>sun; sun ray>sun;
firework>fireworks; fireflies>firefly; glow worm>firefly; bioluminescence>bioluminescent; glow in the dark>bioluminescent;
dappled>dappled light; dappled sunlight>dappled light; headlight>streetlight; bonfire>campfire; torchlight>firelight;
diya>diwali; deepavali>diwali; eid al fitr>eid; ramadan>eid; chinese new year>lunar new year; tet>lunar new year;
spring festival>lunar new year; dia de los muertos>day of the dead; dia de muertos>day of the dead;
valentines day>valentine; valentines>valentine; new years eve>new year; new year eve>new year; hogmanay>new year;
bridal>wedding; bride>wedding; marriage>wedding; confetti>party; birthday>birthday cake; birthday party>birthday cake;
masked ball>masquerade; street party>carnival; fairground>carnival; funfair>carnival; circus>carnival; portugal>lisbon;
portuguese>lisbon; azulejo>lisbon; alfama>lisbon; porto>lisbon; bosphorus>istanbul; turkish>istanbul; turkey>istanbul;
mexican>mexico city; mexico>mexico city; oaxaca>mexico city; balinese>bali; ubud>bali; rajasthan>jaipur; udaipur>jaipur;
indian>jaipur; india>jaipur; patagonian>patagonia; amalfi coast>amalfi; positano>amalfi; capri>amalfi; sicily>amalfi;
korean>seoul; korea>seoul; gaudi>barcelona; spanish>barcelona; spain>barcelona; nyhavn>copenhagen; denmark>copenhagen;
dutch>amsterdam; holland>amsterdam; scotland>highland; scottish>highland; glencoe>highland; moorland>highland;
moors>highland; heathland>highland; norway>fjord; norwegian>fjord; lofoten>fjord; irish>ireland; galway>ireland;
cornish>cornwall; cotswold>cotswolds; bourbon street>new orleans; california>los angeles; californian>los angeles;
malibu>los angeles; golden gate>san francisco; new mexico>santa fe; pueblo>santa fe; mojave>palm springs;
grassland>prairie; great plains>prairie; savannah>savanna; serengeti>savanna; kenya>savanna; swamp>bayou; marsh>bayou;
wetland>bayou; louisiana>bayou; cairo>egypt; egyptian>egypt; nile>egypt; swahili>zanzibar; chinese>shanghai;
china>shanghai; thai>bangkok; thailand>bangkok; vietnam>hanoi; vietnamese>hanoi; hoi an>hanoi; rio>rio de janeiro;
brazil>rio de janeiro; brazilian>rio de janeiro; uluru>outback; australian>outback; australia>outback; peru>andes;
peruvian>andes; andean>andes; nepal>himalaya; himalayan>himalaya; tibet>himalaya; antarctica>arctic; antarctic>arctic;
polar>arctic; iceberg>arctic; mongolia>steppe; mongolian>steppe; french riviera>mediterranean; riviera>mediterranean;
ibiza>mediterranean; mykonos>greece; cyclades>greece; athens>greece; florence>tuscany; siena>tuscany; roman>rome;
parisian>paris; france>paris; french>paris; british>london; osaka>tokyo; shibuya>tokyo; harajuku>kawaii; rooftops>rooftop;
terrace>rooftop; railway>train station; station platform>train station; railway station>train station;
last train>train station; metro>underground; subway>underground; tube station>underground; milkshake>diner; milk bar>diner;
roadside motel>motel; patio>courtyard; riad>courtyard; apple orchard>orchard; grotto>cave; cascade>waterfall; lava>volcano;
volcanic>volcano; magma>volcano; reef>coral reef; rock pool>tide pool; salt lake>salt flat; salar>salt flat;
artisan>workshop; carpentry>workshop; baby room>nursery; wellness>spa; sauna>log cabin; ski lodge>chalet; apres ski>chalet;
cabin>log cabin; poolside>swimming pool; pool party>swimming pool; palazzo>baroque; palace>baroque; chapel>church;
monastery>church; loft>industrial; penthouse>hotel; lobby>hotel; pier>harbour; marina>harbour; dock>harbour; wicker>rattan;
cane>rattan; satin>silk; chiffon>silk; wood panel>wood; parquet>wood; crystal>glass; chromed>chrome; mother of pearl>opal;
opalescent>opal; abalone>opal; holographic>oil slick; iridescent>oil slick; iridescence>oil slick; petrol slick>oil slick;
plaid>tartan; tie dye>psychedelic; nubuck>suede; pottery>ceramic; gem>gemstone; jewelled>gemstone; jewellery>gemstone;
wrought iron>iron; noughties>y2k; early 2000s>y2k; roman empire>ancient rome; gilded age>belle epoque;
moulin rouge>belle epoque; bridgerton>regency; georgian>regency; jane austen>regency; swinging sixties>mod;
mondrian>de stijl; ukiyoe>ukiyo e; woodblock>ukiyo e; hokusai>ukiyo e; monet>impressionist; impressionism>impressionist;
fauvism>fauvist; fauve>fauvist; matisse>fauvist; biophilia>biophilic; cubism>cubist; picasso>cubist;
expressionism>expressionist; william morris>arts and crafts; stealth wealth>quiet luxury; understated luxury>quiet luxury;
dopamine>dopamine decor; frutiger>frutiger aero; skeuomorphic>frutiger aero; cowboy>western; wild west>western;
rodeo>western; ranch>western; ivy league>preppy; collegiate>preppy; varsity>preppy; ballet>balletcore;
ballerina>balletcore; goblin>goblincore; mermaid>mermaidcore; siren>mermaidcore; witchy>whimsigoth; witch>whimsigoth;
tarot>whimsigoth; retrofuturism>retrofuturist; atomic age>retrofuturist; space age>retrofuturist; swiss style>swiss design;
international style>swiss design; utility wear>workwear; warehouse party>rave; acid house>rave; 8 bit>pixel art;
pixel>pixel art; arcade>pixel art; riso>risograph; screen print>risograph; instant photo>polaroid; film photo>polaroid;
technicolor>technicolour; lofi>lo fi; chillhop>lo fi; comic book>pop art; warhol>pop art; hollywood>glamorous;
old hollywood>glamorous; lemon tart>lemonade; masala chai>chai; gluhwein>mulled wine; spritz>aperitivo; aperitif>aperitivo;
blueberries>blueberry; breakfast>brunch; avocado toast>brunch; noodle>ramen; popsicle>sorbet; ice lolly>sorbet;
honeycombs>honeycomb; speculoos>gingerbread; boba>bubble tea; peach melba>stone fruit; curry>spice; masala>spice;
tequila>margarita; cake>birthday cake; licorice>liquorice; loukoum>turkish delight; patisserie>macaron; croissant>bread;
sourdough>bread; red wine>wine; hot chocolate>chocolate; olive tree>olive grove; bramble>hedgerow;
bluebell woods>bluebell wood; hydrangeas>hydrangea; monstera>houseplant; potted plant>houseplant; algae>seaweed;
pampas>pampas grass; pressed flower>dried flower; dried flowers>dried flower; potpourri>dried flower; water lily>lotus;
lemon tree>lemon grove; maple leaf>maple; petal>flower; bouquet>flower; florist>flower; garden party>picnic;
palm tree>tropical; saxophone>jazz; blue note>jazz; speakeasy jazz>jazz; nightclub>disco; dancefloor>disco;
dance floor>disco; mirrorball>disco; opera house>opera; orchestra>classical; piano>classical; symphony>classical;
dancehall>reggae; samba>rio de janeiro; motown>soul; soulful>soul; funky>funk; street style>hip hop;
spanish guitar>flamenco; metalhead>heavy metal; americana>country music; bluegrass>country music;
rock n roll>rock and roll; rockabilly>rock and roll; kpop>k pop; afrobeats>afrobeat; highlife>afrobeat; synthpop>synthwave;
synth pop>synthwave; electronic music>techno; foxes>fox; tigers>tiger; koi pond>koi; macaw>parrot; toucan>parrot;
scarab>beetle; crow>raven; cheetah>leopard; jaguar>leopard; animal print>leopard; bumblebee>bee; orca>whale;
dart frog>tree frog; frog>tree frog; zebra>monochrome; thunderstorm>thunder; spiced>spice; snowy>snow; whitewashed>chalk;
tuscan>tuscany
""".replace("\n", " ").split(";"))

# word -> (chroma multiplier, lightness shift -1..1, warmth -1..1, chroma floor, effect shown to the user)
MODIFIERS = {
    "muted": (.55, 0, 0, 0, "lowers the chroma"), "soft": (.72, .25, 0, 0, "softens contrast and chroma"),
    "subtle": (.55, .05, 0, 0, "lowers the chroma"), "subdued": (.5, 0, 0, 0, "lowers the chroma"),
    "desaturated": (.4, 0, 0, 0, "lowers the chroma"), "dull": (.5, -.05, 0, 0, "lowers the chroma"),
    "dusty": (.55, .12, 0, 0, "greys and lightens"), "faded": (.6, .2, .1, 0, "washes out, slightly warm"),
    "washed": (.5, .3, 0, 0, "washes out"), "smoky": (.5, -.15, 0, 0, "greys and darkens"), "ashy": (.4, .05, 0, 0, "greys"),
    "chalky": (.5, .4, 0, 0, "lightens to chalk"), "powdery": (.55, .4, 0, 0, "lightens to powder"),
    "vivid": (1.4, 0, 0, .17, "raises the chroma"), "vibrant": (1.4, .03, 0, .16, "raises the chroma"),
    "saturated": (1.4, 0, 0, .16, "raises the chroma"), "intense": (1.35, -.05, 0, .15, "raises the chroma"),
    "bold": (1.3, -.03, 0, .15, "raises the chroma"), "electric": (1.6, .05, 0, .2, "pushes chroma to the limit"),
    "neon": (1.8, .25, 0, .22, "pushes chroma to the limit"), "fluorescent": (1.8, .3, 0, .22, "pushes chroma to the limit"),
    "bright": (1.2, .15, 0, .1, "lifts lightness and chroma"), "brilliant": (1.3, .12, 0, .13, "lifts lightness and chroma"),
    "rich": (1.2, -.15, 0, .07, "deepens and enriches"), "lush": (1.2, -.12, 0, .08, "deepens and enriches"),
    "deep": (1.05, -.35, 0, 0, "pulls lightness down"), "dark": (.95, -.5, 0, 0, "pulls lightness down"),
    "inky": (.8, -.6, 0, 0, "pulls lightness down"), "shadowy": (.75, -.45, 0, 0, "pulls lightness down"),
    "light": (.7, .55, 0, 0, "raises lightness"), "pale": (.5, .65, 0, 0, "raises lightness, lowers chroma"),
    "airy": (.6, .5, 0, 0, "raises lightness"), "pastel": (.55, .6, 0, 0, "turns it pastel"), "milky": (.45, .6, 0, 0, "adds white"),
    "creamy": (.6, .5, .4, 0, "adds warm white"), "sheer": (.5, .5, 0, 0, "raises lightness"), "icy": (.6, .5, -.6, 0, "cools and lightens"),
    "warm": (1, 0, .6, 0, "leans it warm"), "warmer": (1, 0, .7, 0, "leans it warm"), "sunny": (1.1, .1, .5, 0, "warms and brightens"),
    "cool": (1, 0, -.6, 0, "leans it cool"), "cold": (.85, 0, -.8, 0, "leans it cool"), "chilly": (.8, .05, -.7, 0, "leans it cool"),
    "burnt": (1, -.25, .3, 0, "browns it"), "toasted": (.8, -.1, .4, 0, "browns it"), "antique": (.75, 0, .2, 0, "ages it"),
    "aged": (.75, -.03, .2, 0, "ages it"), "weathered": (.6, .05, 0, 0, "ages it"), "matte": (.8, 0, 0, 0, "takes the shine off"),
    "earthy": (.7, -.1, .7, 0, "browns and mutes"), "clean": (.9, .15, 0, 0, "clears and lightens"),
    "fresh": (1.05, .12, 0, 0, "clears and lightens"), "natural": (.75, 0, .1, 0, "keeps chroma natural"),
    "organic": (.75, 0, .1, 0, "keeps chroma natural"),
    "sun bleached": (.5, .35, .25, 0, "bleaches it, slightly warm"), "bleached": (.4, .45, 0, 0, "bleaches it"),
    "sun baked": (.9, .05, .5, 0, "warms and dries it"), "sun kissed": (1.1, .12, .45, 0, "warms and brightens"),
    "hazy": (.55, .25, 0, 0, "veils it in haze"), "crisp": (1.05, .15, -.15, 0, "clears and sharpens"),
    "mellow": (.8, .02, .25, 0, "rounds it off, slightly warm"), "velvety": (1.1, -.25, 0, .05, "deepens it like pile"),
    "silky": (.9, .12, 0, 0, "smooths and lifts it"), "glossy": (1.25, .05, 0, .09, "adds shine and chroma"),
    "sparkling": (1.15, .2, 0, .07, "lifts lightness and chroma"), "shimmering": (1.1, .18, 0, 0, "lifts lightness and chroma"),
    "luminous": (1.15, .22, 0, .08, "lights it from within"), "glowing": (1.2, .12, .2, .1, "lights it from within"),
    "radiant": (1.25, .15, .1, .1, "lifts lightness and chroma"), "blazing": (1.45, 0, .4, .16, "heats it up"),
    "scorched": (.9, -.3, .35, 0, "browns and darkens"), "acidic": (1.35, .1, 0, .15, "sharpens the chroma"),
    "zesty": (1.3, .12, .1, .13, "sharpens the chroma"), "sugary": (.75, .4, 0, .06, "sweetens and lightens"),
    "loud": (1.5, 0, 0, .18, "raises the chroma"), "punchy": (1.35, 0, 0, .15, "raises the chroma"),
    "garish": (1.7, .05, 0, .2, "pushes chroma to the limit"), "understated": (.55, 0, 0, 0, "lowers the chroma"),
    "restrained": (.6, 0, 0, 0, "lowers the chroma"), "hushed": (.55, .08, 0, 0, "lowers the chroma"),
    "sober": (.5, -.12, 0, 0, "lowers the chroma"), "sombre": (.55, -.3, -.1, 0, "greys and darkens"),
    "bleak": (.35, -.1, -.35, 0, "drains and cools it"), "murky": (.6, -.3, 0, 0, "clouds and darkens"),
    "dim": (.8, -.35, 0, 0, "pulls lightness down"), "sooty": (.5, -.4, 0, 0, "greys and darkens"),
    "stark": (.85, 0, -.1, 0, "strips it back"), "tarnished": (.6, -.12, .1, 0, "ages it"),
    "burnished": (1.05, -.08, .35, 0, "warms and deepens"), "oxidised": (.75, 0, -.2, 0, "ages and cools it"),
    "translucent": (.6, .4, 0, 0, "raises lightness"), "feathery": (.6, .45, 0, 0, "raises lightness"),
    "grainy": (.8, -.03, .1, 0, "roughens it"), "syrupy": (1.15, -.12, .4, .08, "thickens and warms"),
}
OPPOSITE = {"bright": "muted", "vivid": "muted", "vibrant": "muted", "bold": "muted", "saturated": "muted", "neon": "muted",
            "dark": "light", "deep": "light", "light": "dark", "pale": "deep", "pastel": "rich", "warm": "cool", "cool": "warm",
            "cold": "warm", "muted": "vivid", "dull": "bright", "soft": "bold", "intense": "soft", "electric": "muted",
            "loud": "muted", "garish": "muted", "dim": "bright", "hazy": "crisp", "bleak": "warm", "glossy": "matte", "matte": "glossy"}
# These carry over "and" ("muted pinks and purples"); lightness words do not ("deep navy and cream").
SHARED = {"muted", "subtle", "subdued", "desaturated", "dusty", "faded", "washed", "vivid", "vibrant", "saturated", "electric",
          "neon", "pastel", "bright", "bold"}

ACCENT = {"light", "lamp", "glow", "glint", "hint", "touch", "accent", "pop", "splash", "dash", "spark", "sparkle", "detail",
          "trim", "highlight", "undertone", "flash", "glimmer", "flicker", "streak", "note", "kiss", "window", "sign", "edge",
          "stitching", "speck", "signage", "lighting"}
GROUND = {"background", "wall", "sky", "backdrop", "base", "ground", "floor", "mostly", "mainly", "predominantly", "dominated",
          "dominant", "primarily", "room", "surface", "main", "ceiling"}
GENERIC = {"colour", "color", "tone", "palette", "hue", "shade", "theme", "mood", "atmosphere", "feel", "feeling", "vibe",
           "aesthetic", "look", "style", "scheme", "everything", "overall", "texture", "tint", "interior", "space with"}
NEGATORS = {"no", "without", "not", "avoid", "avoiding", "never", "minus", "exclude", "excluding", "except", "nothing", "zero",
            "skip", "dont", "isnt"}
STOP = set("""a an the of in on at to for from with and or but by as is are be it its my our your their this that these those some
any very really quite just so too like into over under through where when while than then i we you want need make give something
thing kind sort bit little lot more most much many only also plus after before near off up down out old new big small""".split())

_IRREGULAR = {"foggy": "fog", "leaves": "leaf", "sunny": "sunny", "dreamlike": "dreamy", "smokey": "smoky", "wolves": "wolf"}


@dataclass(frozen=True)
class Concept:
    name: str
    group: str
    anchors: tuple[tuple[str, str], ...]
    chroma: float = 0
    light: float = 0
    temp: float = 0
    contrast: str = "medium"
    moods: tuple[str, ...] = ()
    harmony: str = ""


def _table(text: str) -> dict[str, str]:
    return dict(e.strip().rsplit(" ", 1) for e in text.replace("\n", " ").split(";") if e.strip())


COLOURS = _table(_COLOURS)
_ALL = COLOURS | _table(_HELPERS)


def _anchors(text: str) -> tuple[tuple[str, str], ...]:
    """"dusk blue:d amber:a" -> (("dusk blue", "d"), ("amber", "a"))"""
    out, words = [], []
    for word in text.split():
        name, _, role = word.partition(":")
        words.append(name)
        if role:
            out.append((" ".join(words), role))
            words = []
    return tuple(out)


def _concepts() -> dict[str, Concept]:
    out = {}
    for line in _CONCEPTS.strip().splitlines():
        name, group, anchors, shifts, contrast, moods, harmony = line.split("|")
        out[name] = Concept(name, group, _anchors(anchors), *map(float, shifts.split()), contrast,
                            tuple(m.strip() for m in moods.split(",")), harmony)
    for line in _RANGES.strip().splitlines():
        name, anchors = line.split("|")
        out[name] = Concept(name, "range", _anchors(anchors))
    return out


CONCEPTS = _concepts()
_VOCAB = COLOURS.keys() | CONCEPTS.keys() | _ALIASES.keys() | MODIFIERS.keys() | ACCENT | GROUND | GENERIC
_LONG_COLOURS = [c for c in COLOURS if len(c) >= 7 and " " not in c]


@lru_cache(maxsize=None)
def target(name: str) -> tuple[float, float, float]:
    """OKLCH target of a named colour."""
    return engine.oklch(_ALL[name])


def _forms(phrase: str):
    yield phrase
    head, _, last = phrase.rpartition(" ")
    prefix = head + " " if head else ""
    if last in _IRREGULAR:
        yield prefix + _IRREGULAR[last]
    for suffix, swap in (("ies", "y"), ("ish", ""), ("ish", "e"), ("es", ""), ("s", ""), ("y", ""), ("y", "e"), ("ed", "")):
        if last.endswith(suffix) and len(last) - len(suffix) >= 3 and not last.endswith("ss"):
            stem = last[: -len(suffix)]
            yield prefix + stem + swap
            if suffix == "ish" and stem[-1] == stem[-2]:  # reddish
                yield prefix + stem[:-1]


def lookup(phrase: str) -> str | None:
    """Canonical vocabulary entry for a word or phrase, or None."""
    for form in _forms(phrase):
        if form in _VOCAB:
            return _ALIASES.get(form, form)
    if " " not in phrase and len(phrase) >= 7:  # "turqoise", "lavendar", "burgandy"
        return next(iter(difflib.get_close_matches(phrase, _LONG_COLOURS, 1, .87)), None)
    return None


@lru_cache(maxsize=4096)
def _nearest(hex: str) -> tuple[str, ...]:
    l, c, h = engine.oklch(hex)

    def apart(name: str) -> float:  # squared OKLab distance: cheap enough to shortlist before the exact measure
        nl, nc, nh = target(name)
        return (nl - l) ** 2 + nc * nc + c * c - 2 * nc * c * math.cos(math.radians(nh - h))

    # shortcut: the exact nearest name can fall outside the shortlist, lengthen it if names look wrong.
    return tuple(sorted(sorted(COLOURS, key=apart)[:60], key=lambda n: engine.native.delta_e(hex, COLOURS[n]))[:14])


def name_colours(hexes: list[str]) -> list[str]:
    """Nearest named colour for each, without repeating a name inside one palette."""
    used: set[str] = set()
    out = []
    for hex in hexes:
        near = _nearest(hex)
        name = next((n for n in near if n not in used), near[0])
        used.add(name)
        out.append(name.capitalize())
    return out
