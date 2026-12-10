#!/usr/bin/env python3
"""
Sprout Garden — CloudHouse Inspired
Plant-type creatures that grow, produce seeds, cross-breed,
and compete in the Hunt. Full gamified economy.
"""

import random
import json
import os
from typing import Callable, List, Dict, Optional, Tuple
from dataclasses import dataclass, field, asdict


# ==================== REFERENCE DATA (from CloudHouse) ====================
SEED_TYPES = {
    "moss":   {"name": "Moss Pod",     "element": "Earth",  "base_power": 12},
    "ember":  {"name": "Ember Bean",   "element": "Fire",   "base_power": 15},
    "glow":   {"name": "Glowcap",      "element": "Light",  "base_power": 13},
    "pearl":  {"name": "Petal Pearl",  "element": "Bloom",  "base_power": 11},   # fix 7: was "Water" (clashed with Moondew)
    "frost":  {"name": "Frost Nut",    "element": "Ice",    "base_power": 14},
}

VITA_TYPES = {  # Elemental Fertilizers
    "sun":     {"name": "Sunburst",   "element": "Fire",   "bonus": 8},
    "moon":    {"name": "Moondew",    "element": "Water",  "bonus": 7},
    "thunder": {"name": "Thunder",    "element": "Storm",  "bonus": 10},
    "rainbow": {"name": "Rainbow",    "element": "Prism",  "bonus": 12},
}

VARIETY_NAMES = {
    ("moss", "sun"): "Sunsprig",      ("moss", "moon"): "Moonmoss",
    ("moss", "thunder"): "Stormfern", ("moss", "rainbow"): "Prismoss",
    ("ember", "sun"): "Blazebean",    ("ember", "moon"): "Emberwisp",
    ("ember", "thunder"): "Sparkbean",("ember", "rainbow"): "Fire Opal",
    ("glow", "sun"): "Toadstool Tot", ("glow", "moon"): "Lumishroom",
    ("glow", "thunder"): "Zap Puffball", ("glow", "rainbow"): "Candycap",
    ("pearl", "sun"): "Sunpetal",     ("pearl", "moon"): "Moonlily",
    ("pearl", "thunder"): "Rain Lily",("pearl", "rainbow"): "Opaline",
    ("frost", "sun"): "Slushbud",     ("frost", "moon"): "Aurora Nut",
    ("frost", "thunder"): "Hailstone",("frost", "rainbow"): "Crystalline",
}


# ==================== SPROUT ====================
CLASS_BY_ELEMENT = {
    "Earth": "Forest Guardian",
    "Fire": "Ember Warden",
    "Light": "Glow Keeper",
    "Bloom": "Petal Sage",
    "Water": "Tide Sage",
    "Ice": "Frost Sentinel",
}

MOODS = ["Curious", "Happy", "Sleepy", "Playful", "Content", "Excited", "Calm", "Mischievous"]
MAX_HP_BASE, MAX_HP_CAP = 100, 120


def ask_int(prompt: str, default: Optional[int] = None) -> Optional[int]:
    """fix 6: blank or non-numeric input no longer crashes the game"""
    raw = input(prompt).strip()
    if not raw:
        return default
    try:
        return int(raw)
    except ValueError:
        print("Please type a number.")
        return None


def ask_float(prompt: str, default: float) -> float:
    raw = input(prompt).strip()
    try:
        return float(raw) if raw else default
    except ValueError:
        print(f"Using {default}.")
        return default

@dataclass
class Sprout:
    name: str
    seed_type: str
    vita_type: str
    level: int = 1
    exp: int = 0
    hunger: float = 80.0          # 0-100
    thirst: float = 80.0
    health: float = 100.0
    energy: float = 100.0
    happiness: float = 70.0
    seeds_produced: int = 0
    abilities: List[str] = field(default_factory=list)
    is_hybrid: bool = False
    hybrid_parents: Tuple[str, str] = ("", "")
    unique_id: str = field(default_factory=lambda: f"SP{random.randint(10000,99999)}")
    mood: str = ""                 # fix 4: empty so __post_init__ really picks a random mood
    on_seed: Optional[Callable[[str], None]] = field(default=None, repr=False, compare=False)

    def __post_init__(self):
        if not self.abilities:
            self.abilities = self._generate_abilities()
        if not self.mood:
            self.mood = random.choice(MOODS)

    @property
    def variety(self) -> str:
        if self.is_hybrid:
            return self.name
        return VARIETY_NAMES.get((self.seed_type, self.vita_type), "Unknown Sprout")

    @property
    def element(self) -> str:
        return SEED_TYPES[self.seed_type]["element"]

    @property
    def sprout_class(self) -> str:
        return CLASS_BY_ELEMENT.get(self.element, "Wild Sprout")

    def _generate_abilities(self) -> List[str]:
        base = {
            "Earth": ["Root Bind", "Spore Burst", "Bark Armor"],
            "Fire": ["Ember Shot", "Flame Bloom", "Heat Aura"],
            "Light": ["Glow Pulse", "Photon Burst", "Illuminate"],
            "Bloom": ["Petal Wave", "Pollen Drift", "Mist Veil"],
            "Water": ["Dew Drop", "Tide Pull", "Mist Veil"],
            "Ice": ["Frost Spike", "Chill Wind", "Crystal Guard"],
        }
        vita_extra = {
            "sun": "Solar Flare",
            "moon": "Lunar Tide",
            "thunder": "Storm Strike",
            "rainbow": "Prism Burst",
        }
        abs_list = random.sample(base.get(self.element, ["Basic Attack"]), 2)
        if self.vita_type in vita_extra:
            abs_list.append(vita_extra[self.vita_type])
        return abs_list

    def gain_exp(self, amount: int):
        self.exp += amount
        while self.exp >= self.level * 50:
            self.exp -= self.level * 50
            self.level += 1
            self.health = min(self.max_health, self.health + 5)
            print(f"  ✨ {self.name} leveled up to {self.level}!")
            if self.level % 3 == 0 and random.random() < 0.6:
                self._produce_seed()

    @property
    def max_health(self) -> int:
        # fix 5: one max HP used everywhere (100, +5 per level, capped at 120)
        return min(MAX_HP_CAP, MAX_HP_BASE + 5 * (self.level - 1))

    def _produce_seed(self):
        self.seeds_produced += 1
        if self.on_seed:                 # fix 1: the seed goes into the player's inventory
            self.on_seed(self.seed_type)
        print(f"  🌱 {self.name} produced a {SEED_TYPES[self.seed_type]['name']} seed!")

    def update_needs(self, hours: float = 1.0):
        self.hunger = max(0, self.hunger - hours * 3.5)
        self.thirst = max(0, self.thirst - hours * 4.5)
        # fix 2: resting over time brings energy back (training is what spends it)
        self.energy = min(100, self.energy + hours * 2.5)
        if self.hunger < 20 or self.thirst < 15:
            self.happiness -= 6 * hours
            self.health -= 2 * hours
            if random.random() < 0.3:
                self.mood = random.choice(["Sleepy", "Content"])
        if self.hunger > 70 and self.thirst > 70:
            self.happiness = min(100, self.happiness + 1.5 * hours)
            if random.random() < 0.4:
                self.mood = random.choice(["Happy", "Playful", "Curious", "Excited"])
        if self.hunger > 50 and self.thirst > 50:   # fix 2: a well-fed Sprout heals
            self.health += 3 * hours
        self.health = max(0, min(self.max_health, self.health))
        self.happiness = max(0, min(100, self.happiness))

    def feed(self, quality: int = 1):
        self.hunger = min(100, self.hunger + 20 + quality * 5)
        self.happiness = min(100, self.happiness + 5)
        self.gain_exp(5 + quality * 2)
        self.mood = random.choice(["Happy", "Content", "Playful"])

    def water(self):
        self.thirst = min(100, self.thirst + 25)
        self.happiness = min(100, self.happiness + 4)
        self.mood = random.choice(["Curious", "Calm", "Happy"])

    def status_bar(self) -> str:
        hp_pct = int(self.health)
        mood_icon = {"Curious": "☁️", "Happy": "😊", "Sleepy": "😴", "Playful": "✨",
                     "Content": "😌", "Excited": "🌟", "Calm": "🍃", "Mischievous": "😈"}.get(self.mood, "☁️")
        return f"""
┌─────────────────────────────────────────┐
│  {self.name:<20}                    │
│  Class: {self.sprout_class:<22}         │
│                                         │
│  HP: {hp_pct:>3}/{self.max_health}  {"█" * (hp_pct * 10 // self.max_health)}{"░" * (10 - hp_pct * 10 // self.max_health)}   │
│                                         │
│  Mood: {self.mood} {mood_icon}                    │
│  Level: {self.level}   Element: {self.element}       │
│  Hunger: {self.hunger:5.1f}%   Thirst: {self.thirst:5.1f}%  │
│  Energy: {self.energy:5.1f}%   Happy: {self.happiness:5.1f}%   │
│  Abilities: {', '.join(self.abilities[:3])}
│  Seeds produced: {self.seeds_produced}              │
└─────────────────────────────────────────┘"""


# ==================== ECONOMY & INVENTORY ====================
class Player:
    def __init__(self):
        self.currency = 250          # "Dewdrops"
        self.seeds: Dict[str, int] = {"moss": 3, "ember": 2, "glow": 1, "pearl": 1, "frost": 1}
        self.fertilizer: Dict[str, int] = {"sun": 2, "moon": 1, "thunder": 1, "rainbow": 0}
        self.items: Dict[str, int] = {"basic_food": 5, "premium_food": 1, "growth_tonic": 0}
        self.environments: List[str] = ["Cloud Meadow"]
        self.current_env = "Cloud Meadow"
        self.env_upgrades: Dict[str, int] = {"Cloud Meadow": 1}
        self.sprouts: List[Sprout] = []
        self.hunt_wins = 0
        self.hunt_losses = 0

    def add_sprout(self, sprout: "Sprout"):
        def collect(seed_type: str):
            self.seeds[seed_type] = self.seeds.get(seed_type, 0) + 1
        sprout.on_seed = collect
        self.sprouts.append(sprout)

    def can_afford(self, cost: int) -> bool:
        return self.currency >= cost

    def spend(self, amount: int) -> bool:
        if self.can_afford(amount):
            self.currency -= amount
            return True
        return False

    def earn(self, amount: int):
        self.currency += amount
        print(f"  +{amount} Dewdrops (Total: {self.currency})")


# ==================== ENVIRONMENTS ====================
ENVIRONMENTS = {
    "Cloud Meadow":     {"cost": 0,    "growth_mult": 1.0, "desc": "Gentle floating grassland"},
    "Ember Ridge":      {"cost": 400,  "growth_mult": 1.3, "desc": "Warm volcanic slopes"},
    "Moonlit Grove":    {"cost": 600,  "growth_mult": 1.2, "desc": "Soft silver light, perfect for water types"},
    "Storm Spire":      {"cost": 900,  "growth_mult": 1.5, "desc": "Constant lightning, boosts thunder"},
    "Prism Falls":      {"cost": 1200, "growth_mult": 1.6, "desc": "Rainbow mists, rare hybrids thrive"},
    "Frosted Peak":     {"cost": 800,  "growth_mult": 1.25,"desc": "Crystal clear air, ice affinity"},
}


# ==================== SHOP ====================
SHOP = {
    "food": {
        "basic_food":   {"cost": 15,  "name": "Leaf Mash",     "effect": "basic feed"},
        "premium_food": {"cost": 45,  "name": "Nectar Nectar", "effect": "better feed + exp"},
        "growth_tonic": {"cost": 80,  "name": "Growth Tonic",  "effect": "instant exp boost"},
    },
    "fertilizer": {
        "sun":     {"cost": 60,  "name": "Sunburst Fertilizer"},
        "moon":    {"cost": 55,  "name": "Moondew Fertilizer"},
        "thunder": {"cost": 85,  "name": "Thunder Fertilizer"},
        "rainbow": {"cost": 140, "name": "Rainbow Fertilizer"},
    },
    "seeds": {
        "moss":   {"cost": 40},
        "ember":  {"cost": 55},
        "glow":   {"cost": 50},
        "pearl":  {"cost": 45},
        "frost":  {"cost": 60},
    }
}


# ==================== SEED CROSS ENGINE ====================
class SeedCrossEngine:
    @staticmethod
    def cross(parent1: Sprout, parent2: Sprout, player: Player) -> Optional[Sprout]:
        if parent1.level < 4 or parent2.level < 4:
            print("Both sprouts must be at least level 4 to breed.")
            return None
        if parent1.seeds_produced < 1 or parent2.seeds_produced < 1:
            print("Both parents must have produced at least one seed.")
            return None

        # Consume one seed from each parent type
        s1, s2 = parent1.seed_type, parent2.seed_type
        if player.seeds.get(s1, 0) < 1 or player.seeds.get(s2, 0) < 1:
            print("Not enough parent seeds in inventory to cross.")
            return None
        player.seeds[s1] -= 1
        player.seeds[s2] -= 1

        # Determine hybrid seed type (biased toward stronger parent)
        hybrid_seed = s1 if parent1.level >= parent2.level else s2
        if random.random() < 0.3:
            hybrid_seed = random.choice([s1, s2])

        # Vita inheritance
        hybrid_vita = parent1.vita_type if random.random() < 0.5 else parent2.vita_type

        name = SeedCrossEngine._hybrid_name(parent1, parent2)
        hybrid = Sprout(
            name=name,
            seed_type=hybrid_seed,
            vita_type=hybrid_vita,
            is_hybrid=True,
            hybrid_parents=(parent1.variety, parent2.variety),
            level=1
        )
        # Extra hybrid ability
        hybrid.abilities.append(random.choice(["Hybrid Vigor", "Cross Bloom", "Elemental Fusion", "Seed Surge"]))
        hybrid.health = 110
        print(f"\n🌟 Seed Cross Success!")
        print(f"   {parent1.name} × {parent2.name}")
        print(f"   → {hybrid.name} ({SEED_TYPES[hybrid_seed]['name']} + {VITA_TYPES[hybrid_vita]['name']})")
        return hybrid

    @staticmethod
    def _hybrid_name(p1: Sprout, p2: Sprout) -> str:
        prefixes = [p1.variety[:4], p2.variety[:4], p1.element[:3], p2.element[:3]]
        suffixes = ["bloom", "sprout", "wisp", "bud", "flare", "moss", "petal"]
        return random.choice(prefixes).capitalize() + random.choice(suffixes)


# ==================== HUNT ARENA ====================
class HuntArena:
    def __init__(self, player: Player):
        self.player = player

    def train(self, sprout: Sprout):
        if sprout.energy < 30:
            print(f"{sprout.name} is too tired to train.")
            return
        sprout.energy -= 20
        sprout.gain_exp(15)
        print(f"{sprout.name} trained hard! Energy down, exp gained.")

    def enter_hunt(self, sprout: Sprout, bet_seeds: int = 1):
        if bet_seeds < 1:
            print("Must bet at least 1 seed.")
            return
        seed_type = sprout.seed_type
        if self.player.seeds.get(seed_type, 0) < bet_seeds:
            print(f"Not enough {SEED_TYPES[seed_type]['name']} seeds to bet.")
            return

        print(f"\n⚔️  HUNT ARENA — {sprout.name} vs Opponent")
        print(f"Betting {bet_seeds} {SEED_TYPES[seed_type]['name']} seed(s)")

        # Generate opponent
        opp_seed = random.choice(list(SEED_TYPES.keys()))
        opp_vita = random.choice(list(VITA_TYPES.keys()))
        opponent = Sprout(
            name=f"Wild {VARIETY_NAMES.get((opp_seed, opp_vita), 'Sprout')}",
            seed_type=opp_seed,
            vita_type=opp_vita,
            level=max(1, sprout.level + random.randint(-1, 2))
        )

        # Simple ability-based combat
        player_power = sprout.level * 10 + len(sprout.abilities) * 8 + SEED_TYPES[sprout.seed_type]["base_power"]
        opp_power = opponent.level * 10 + len(opponent.abilities) * 8 + SEED_TYPES[opponent.seed_type]["base_power"]
        player_power += random.randint(-15, 20)
        opp_power += random.randint(-15, 20)

        print(f"  {sprout.name} uses {random.choice(sprout.abilities)}!")
        print(f"  {opponent.name} counters with {random.choice(opponent.abilities)}!")

        if player_power > opp_power:
            reward_seeds = bet_seeds * 2
            currency_reward = 40 + sprout.level * 8 + bet_seeds * 15
            special = random.choice(["none", "growth_tonic", "premium_food", "rainbow fertilizer chance"])
            self.player.seeds[seed_type] += reward_seeds - bet_seeds  # net gain
            self.player.earn(currency_reward)
            self.player.hunt_wins += 1
            print(f"  🏆 Victory! Won {reward_seeds} seeds + {currency_reward} Dewdrops")
            if special != "none" and random.random() < 0.4:
                print(f"  ✨ Bonus: {special}")
                if "tonic" in special:
                    self.player.items["growth_tonic"] = self.player.items.get("growth_tonic", 0) + 1
                elif special == "premium_food":
                    self.player.items["premium_food"] = self.player.items.get("premium_food", 0) + 1
                elif "rainbow" in special:   # fix 3: the rainbow fertilizer bonus is actually given
                    self.player.fertilizer["rainbow"] = self.player.fertilizer.get("rainbow", 0) + 1
        else:
            self.player.seeds[seed_type] -= bet_seeds
            self.player.hunt_losses += 1
            print(f"  💀 Defeat. Lost {bet_seeds} seed(s).")
            sprout.happiness = max(0, sprout.happiness - 10)


# ==================== MAIN GAME ====================
class SproutGardenGame:
    def __init__(self):
        self.player = Player()
        self.cross = SeedCrossEngine()
        self.arena = HuntArena(self.player)
        self._start_sprouts()

    def _start_sprouts(self):
        s1 = Sprout("Sunsprig", "moss", "sun")
        s1.mood = "Curious"
        s2 = Sprout("Blazebean", "ember", "sun")
        s2.mood = "Playful"
        self.player.add_sprout(s1)
        self.player.add_sprout(s2)

    def plant_sprout(self):
        print("\n=== Plant a Sprout ===")
        print("Available seeds:")
        for k, v in self.player.seeds.items():
            if v > 0:
                print(f"  {k}: {v} ({SEED_TYPES[k]['name']})")
        seed = input("Seed type: ").strip().lower()
        if seed not in self.player.seeds or self.player.seeds[seed] < 1:
            print("No such seed.")
            return
        print("Available fertilizers:")
        for k, v in self.player.fertilizer.items():
            if v > 0:
                print(f"  {k}: {v} ({VITA_TYPES[k]['name']})")
        vita = input("Fertilizer: ").strip().lower()
        if vita not in self.player.fertilizer or self.player.fertilizer[vita] < 1:
            print("No such fertilizer.")
            return
        variety = VARIETY_NAMES.get((seed, vita), "Sprout")
        print(f"\nThis combination creates a {variety} ({CLASS_BY_ELEMENT.get(SEED_TYPES[seed]['element'], 'Sprout')})")
        name = input("Name your Sprout (press Enter for default): ").strip()
        if not name:
            name = variety
        sprout = Sprout(name, seed, vita)
        self.player.seeds[seed] -= 1
        self.player.fertilizer[vita] -= 1
        self.player.add_sprout(sprout)
        print(f"\nPlanted {sprout.name}!")
        print(sprout.status_bar())

    def shop_menu(self):
        while True:
            print(f"\n=== SHOP (Dewdrops: {self.player.currency}) ===")
            print("1. Buy Food")
            print("2. Buy Elemental Fertilizer")
            print("3. Buy Seeds")
            print("4. Buy / Upgrade Environment")
            print("0. Back")
            c = input("Choice: ").strip()
            if c == "1":
                for k, v in SHOP["food"].items():
                    print(f"  {k}: {v['name']} — {v['cost']} Dewdrops")
                item = input("Buy which? ").strip()
                if item in SHOP["food"] and self.player.spend(SHOP["food"][item]["cost"]):
                    self.player.items[item] = self.player.items.get(item, 0) + 1
                    print("Purchased!")
            elif c == "2":
                for k, v in SHOP["fertilizer"].items():
                    print(f"  {k}: {v['name']} — {v['cost']}")
                item = input("Buy which? ").strip()
                if item in SHOP["fertilizer"] and self.player.spend(SHOP["fertilizer"][item]["cost"]):
                    self.player.fertilizer[item] = self.player.fertilizer.get(item, 0) + 1
                    print("Purchased!")
            elif c == "3":
                for k, cost in SHOP["seeds"].items():
                    print(f"  {k}: {SEED_TYPES[k]['name']} — {cost['cost']}")
                item = input("Buy which? ").strip()
                if item in SHOP["seeds"] and self.player.spend(SHOP["seeds"][item]["cost"]):
                    self.player.seeds[item] = self.player.seeds.get(item, 0) + 1
                    print("Purchased!")
            elif c == "4":
                for name, data in ENVIRONMENTS.items():
                    owned = "OWNED" if name in self.player.environments else f"{data['cost']} Dewdrops"
                    print(f"  {name}: {data['desc']} — {owned}")
                env = input("Buy which environment? ").strip()
                if env in ENVIRONMENTS and env not in self.player.environments:
                    if self.player.spend(ENVIRONMENTS[env]["cost"]):
                        self.player.environments.append(env)
                        print(f"Unlocked {env}!")
            elif c == "0":
                break

    def main_menu(self):
        while True:
            print("\n" + "═"*50)
            print("🌱 SPROUT GARDEN — CloudHouse")
            print(f"Dewdrops: {self.player.currency} | Sprouts: {len(self.player.sprouts)} | Env: {self.player.current_env}")
            print("═"*50)
            print("1. View Sprouts")
            print("2. Plant new Sprout (seed + fertilizer)")
            print("3. Care for Sprout (feed/water)")
            print("4. Breed (Seed Cross Engine)")
            print("5. Hunt Arena (bet seeds)")
            print("6. Shop")
            print("7. Advance time (needs decay, exp from care)")
            print("8. Switch Environment")
            print("0. Exit")
            choice = input("\n> ").strip()

            if choice == "1":
                for i, s in enumerate(self.player.sprouts):
                    print(f"{i+1}. {s.name} Lv.{s.level} ({s.variety})")
                idx = input("Detail which? (number or blank): ")
                if idx.isdigit() and 1 <= int(idx) <= len(self.player.sprouts):
                    print(self.player.sprouts[int(idx)-1].status_bar())

            elif choice == "2":
                self.plant_sprout()

            elif choice == "3":
                self._care_menu()

            elif choice == "4":
                self._breed_menu()

            elif choice == "5":
                self._hunt_menu()

            elif choice == "6":
                self.shop_menu()

            elif choice == "7":
                hours = ask_float("Advance how many hours? ", 4.0)
                for s in self.player.sprouts:
                    s.update_needs(hours)
                    if s.happiness > 60:
                        s.gain_exp(int(hours * 2))
                print(f"Time advanced {hours} hours. Needs updated.")

            elif choice == "8":
                print("Owned:", ", ".join(self.player.environments))
                env = input("Switch to: ").strip()
                if env in self.player.environments:
                    self.player.current_env = env
                    print(f"Now in {env}")

            elif choice == "0":
                print("Your sprouts will keep growing on the floating islands...")
                break

    def _care_menu(self):
        if not self.player.sprouts:
            return
        for i, s in enumerate(self.player.sprouts):
            print(f"{i+1}. {s.name}")
        idx = (ask_int("Which sprout? ") or 0) - 1
        if not (0 <= idx < len(self.player.sprouts)):
            return
        s = self.player.sprouts[idx]
        print("1. Feed basic  2. Feed premium  3. Water  4. Use Growth Tonic")
        a = input("Action: ").strip()
        if a == "1" and self.player.items.get("basic_food", 0) > 0:
            self.player.items["basic_food"] -= 1
            s.feed(1)
        elif a == "2" and self.player.items.get("premium_food", 0) > 0:
            self.player.items["premium_food"] -= 1
            s.feed(2)
        elif a == "3":
            s.water()
        elif a == "4" and self.player.items.get("growth_tonic", 0) > 0:
            self.player.items["growth_tonic"] -= 1
            s.gain_exp(40)
            print("Growth tonic used!")

    def _breed_menu(self):
        living = [s for s in self.player.sprouts if s.level >= 4]
        if len(living) < 2:
            print("Need at least two level 4+ sprouts.")
            return
        for i, s in enumerate(self.player.sprouts):
            print(f"{i+1}. {s.name} Lv.{s.level} (seeds produced: {s.seeds_produced})")
        i1 = (ask_int("Parent 1: ") or 0) - 1
        i2 = (ask_int("Parent 2: ") or 0) - 1
        if 0 <= i1 < len(self.player.sprouts) and 0 <= i2 < len(self.player.sprouts) and i1 != i2:
            baby = self.cross.cross(self.player.sprouts[i1], self.player.sprouts[i2], self.player)
            if baby:
                self.player.add_sprout(baby)
                self.player.earn(30)  # breeding reward

    def _hunt_menu(self):
        if not self.player.sprouts:
            return
        for i, s in enumerate(self.player.sprouts):
            print(f"{i+1}. {s.name} Lv.{s.level} Energy:{s.energy:.0f}")
        idx = (ask_int("Which sprout enters the Hunt? ") or 0) - 1
        if not (0 <= idx < len(self.player.sprouts)):
            return
        bet = ask_int("Bet how many seeds? ", 1)
        if bet is None:
            return
        self.arena.enter_hunt(self.player.sprouts[idx], bet)


if __name__ == "__main__":
    print("Welcome to Sprout Garden — inspired by CloudHouse")
    print("Raise plant creatures, produce seeds, cross-breed, and compete in the Hunt!")
    game = SproutGardenGame()
    game.main_menu()
