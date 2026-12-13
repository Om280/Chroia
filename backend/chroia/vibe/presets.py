"""Starting points and surprise sentences. Previews are computed by the generator, never typed in."""
import random
from functools import lru_cache

from .generate import generate
from .interpret import interpret

PRESETS = [
    ("Feeling", [
        ("Bittersweet goodbye", "A bittersweet goodbye at the train station, cocoa and lavender grey with a flash of blood orange"),
        ("Euphoric", "Euphoric at first light, shocking pink and mango over an aquamarine sea"),
        ("Grateful", "A grateful afternoon, toast, honey and sage with cream linen"),
        ("Homesick", "Homesick on a rainy evening, faded denim, biscuit and one brick red window"),
        ("Wanderlust", "Wanderlust in the desert, saffron, indigo and a moonstone sky"),
        ("Restless", "A restless night in Berlin, soot and storm blue with acid green signs"),
        ("Healing", "A healing garden after rain, sage, milk and plaster pink"),
        ("Solitude", "Solitude beside a fjord, spruce and mist with one amber window"),
        ("Heartbreak", "Heartbreak at 3am, blackberry and cold grey with a streak of lipstick red"),
    ]),
    ("Atmosphere", [
        ("Lavender sunset", "A dreamy lavender sunset with muted pinks and soft purples"),
        ("Rain and lamplight", "A rainy evening in an old European city with deep navy, warm golden lights and nostalgic undertones"),
        ("First frost", "Frosty winter morning, pale ice blue, silver birch and a touch of cranberry"),
        ("Midnight and candlelight", "An elegant dark theme inspired by midnight and candlelight"),
        ("Before the storm", "Storm over the sea, slate and gunmetal with a flash of citrine"),
        ("Blue hour", "Rooftops at blue hour, delft blue and powder blue with amber windows"),
    ]),
    ("Place", [
        ("Desert at dusk", "Desert at dusk, clay and dusty rose fading into a deep plum sky"),
        ("Aegean noon", "Whitewashed Greek island at midday, cobalt shutters and hints of hot pink bougainvillea"),
        ("Kyoto garden", "A quiet Kyoto garden, matcha moss, stone and a touch of vermilion"),
        ("Marrakech market", "Marrakech spice market with saffron, terracotta walls and hints of cobalt"),
        ("Lisbon in August", "Lisbon in late summer, limestone, delft blue and Naples yellow"),
        ("Mexico City patio", "A Mexico City courtyard, basalt, jacaranda and hot pink walls"),
        ("Highland loch", "A Highland loch in autumn, heather, peat and mist"),
    ]),
    ("Flavour", [
        ("Blood orange spritz", "Aperitivo in the courtyard, blood orange, olive and melon"),
        ("Fig and honey", "Ripe figs and honey on oatmeal linen"),
        ("Matcha and strawberry", "Matcha, strawberry and milk in a bright cafe"),
        ("Chai by the fire", "Masala chai by the fireplace, cinnamon, toast and cream"),
        ("Blueberry and lemon", "Blueberry sorbet with lemon and a hint of mint"),
    ]),
    ("Contrast", [
        ("Oxblood and ice", "Velvety oxblood against crisp ice blue"),
        ("Concrete, candyfloss", "Brutalist concrete with a splash of candyfloss"),
        ("Tweed and neon", "Heather tweed with neon orange stitching"),
        ("Disco in the chapel", "A disco in a chapel, limestone, mauveine and gold"),
        ("Cobalt in the dunes", "Sun-bleached desert with a single flash of cobalt"),
        ("Lilac and mustard", "Pale lilac silk with mustard corduroy"),
    ]),
    ("Era", [
        ("Seventies, faded", "Retro 1970s palette with faded colours, avocado, mustard and burnt orange"),
        ("Deco evening", "Art deco hotel bar in bottle green and black with old gold details"),
        ("Bauhaus poster", "Bauhaus poster, bold red, blue and yellow on bone"),
        ("Victorian library", "Victorian library, oxblood leather, walnut and brass accents"),
        ("Space age lounge", "Space age hotel lounge, cream, cocoa and safety orange with chrome details"),
        ("Woodblock wave", "A ukiyo-e print of the sea, Prussian blue, parchment and a touch of vermilion"),
    ]),
    ("Interior", [
        ("Scandinavian calm", "Minimalist Scandinavian interior with warm neutrals"),
        ("Wabi-sabi studio", "Wabi-sabi studio, clay, linen and charcoal"),
        ("Olive kitchen", "Rustic kitchen with olive cabinets, cream walls and copper details"),
        ("Plaster and oxblood", "Blush pink walls, oak floor and oxblood accents"),
        ("Japandi bedroom", "A sleepy japandi bedroom, oyster, loden and toasted oak"),
    ]),
    ("Nature", [
        ("Botanical garden", "Botanical garden with earthy greens"),
        ("Forest floor", "Forest floor in autumn, moss, umber and rust"),
        ("Tide pool", "Tide pool, deep teal water, seafoam and a pop of coral"),
        ("Wildflower meadow", "Wildflower meadow in early summer, cornflower, poppy and straw"),
        ("Bluebell wood", "A bluebell wood in dappled light, fern and tea green"),
    ]),
    ("Digital", [
        ("Neon district", "Futuristic cyberpunk city with electric blue and vivid magenta"),
        ("Night dashboard", "Dark ink interface with cool grey and a spearmint accent"),
        ("Soft launch", "Clean airy product page, off white and periwinkle with peach accents"),
        ("Glass and sky", "Frutiger aero interface, celeste, capri blue and glossy green"),
    ]),
]

# Any two feelings from one row can share a sentence.
FEELINGS = {
    "quiet": ("calm", "tender", "meditative", "sleepy", "contented", "shy", "dreamy"),
    "wistful": ("bittersweet", "nostalgic", "homesick", "yearning", "wistful", "tender", "vulnerable"),
    "bright": ("optimistic", "joyful", "carefree", "playful", "grateful", "blissful", "cheeky", "whimsical"),
    "charged": ("passionate", "sensual", "decadent", "glamorous", "dramatic", "confident", "triumphant"),
    "dark": ("mysterious", "secretive", "hypnotic", "eerie", "surreal", "restless", "mischievous"),
    "open": ("adventurous", "curious", "awestruck", "hopeful", "wild"),
    "steady": ("grounded", "resilient", "austere", "honest", "solitary", "elegant"),
}
# Scenes with the feelings that suit them and the lights that can fall on them, so no desert meets the snow.
SCENES = [
    ("quiet wistful bright charged dark open",
     ("Lisbon rooftops", "Istanbul rooftops", "a Paris cafe", "the Berlin underground", "a Mexico City courtyard", "a Hong Kong market",
      "Copenhagen harbour", "the streets of Edinburgh", "the streets of New Orleans", "the streets of Havana", "a Seoul rooftop",
      "a New York diner", "a Vienna train station", "the streets of Hanoi", "an Amsterdam bookshop", "the streets of Venice"),
     ("at blue hour", "at dusk", "at first light", "after rain", "at golden hour", "after midnight", "in late summer",
      "on a rainy evening", "on a foggy morning", "by lamplight")),
    ("quiet wistful bright open",
     ("the Amalfi coast", "a lighthouse on the coast", "a Cornish harbour", "a Bali beach", "a tide pool", "a Greek island",
      "the Irish coast", "a coral reef", "the Zanzibar coast", "a seaside swimming pool"),
     ("at first light", "at sunset", "at golden hour", "in late summer", "at blue hour", "by moonlight", "at midday", "after rain")),
    ("quiet wistful dark open steady",
     ("the Sahara", "the outback", "a desert motel", "the savanna", "a Santa Fe courtyard", "the steppe", "the streets of Jaipur",
      "a desert canyon", "the prairie", "Palm Springs"),
     ("at dusk", "at golden hour", "at first light", "in a heatwave", "by firelight", "under a starry sky", "at twilight",
      "before a thunderstorm")),
    ("quiet wistful dark open steady",
     ("a Norwegian fjord", "the Arctic", "an alpine lake", "the Highlands", "the Himalaya", "an alpine chalet", "a log cabin on a lake",
      "Patagonia", "the tundra", "Iceland"),
     ("at first light", "in fog", "at blue hour", "under the northern lights", "after snowfall", "at twilight", "by moonlight",
      "in winter sun", "in the thaw")),
    ("quiet wistful bright dark open",
     ("a bluebell wood", "an olive grove", "a lemon grove", "a wildflower meadow", "a Kyoto garden", "a Tuscan vineyard", "an orchard",
      "a rainforest waterfall", "an old greenhouse", "a bamboo forest", "a countryside hedgerow"),
     ("at dawn", "in dappled light", "after rain", "at dusk", "at golden hour", "by moonlight", "in spring", "in late summer",
      "under a full moon")),
    ("quiet wistful charged dark steady",
     ("a velvet theatre", "a Victorian library", "an art deco hotel", "an old ballroom", "a jazz bar", "a marble museum",
      "a mid-century hotel", "a bohemian cafe", "a gothic church", "an old cinema", "a japandi spa", "a rococo palace"),
     ("by candlelight", "by lamplight", "on a rainy evening", "in winter sun", "at golden hour", "after midnight",
      "in the afternoon", "at dusk")),
]
ACCENTS = {
    ("touch", "hint", "splash", "flash", "note", "streak", "pop"): (
        "marigold", "vermilion", "cherry", "coral", "saffron", "citrine", "turquoise", "cobalt", "fuchsia", "persimmon", "tangerine",
        "emerald", "amethyst", "raspberry", "poppy", "jade", "ultramarine", "lemon", "flamingo", "violet", "lipstick red",
        "blood orange", "moonstone", "guava", "mango", "absinthe", "geranium", "shocking pink", "chartreuse", "peach", "lilac",
        "mint", "periwinkle", "candyfloss"),
    ("glint", "glimmer", "touch"): ("gold", "brass", "copper", "silver", "bronze", "rose gold"),
}
PATTERNS = ("{scene} {light}, {feeling}, with a {touch} of {colour}", "{feeling}, like {scene} {light}, with a {touch} of {colour}",
            "something {feeling}: {scene} {light}, with a {touch} of {colour}",
            "the {feeling} side of {scene} {light}, with a {touch} of {colour}")


@lru_cache(maxsize=1)
def presets() -> list[dict]:
    return [{"id": label.lower().replace(",", "").replace(" ", "-"), "label": label, "text": text, "group": group,
             "preview": [c.hex for c in generate(interpret(text), 6)[0].colors]}
            for group, entries in PRESETS for label, text in entries]


def surprise(rng=random) -> str:
    """One sentence of scene, light, one or two feelings and an accent."""
    rows, scenes, lights = rng.choice(SCENES)
    feelings = rng.sample(FEELINGS[rng.choice(rows.split())], rng.choice((1, 2, 2)))
    touches, colours = rng.choices(list(ACCENTS.items()), (5, 1))[0]
    text = rng.choice(PATTERNS).format(scene=rng.choice(scenes), light=rng.choice(lights), feeling=" and ".join(feelings),
                                       touch=rng.choice(touches), colour=rng.choice(colours))
    return text[0].upper() + text[1:]
