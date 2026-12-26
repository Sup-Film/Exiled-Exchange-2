---
title: Price Check
---

<!-- omit in toc -->
## Price Check

This page describes each part of the price check window. It searches the [trade site](https://www.pathofexile.com/trade2) for items like yours and puts the price first.

For the hotkeys, see [Quick Start](/quick-start).

<!-- omit in toc -->
## Table of Contents

- [Price](#price)
- [Item properties](#item-properties)
- [Item Editor](#item-editor)
  - [Augments](#augments)
    - [Auto-Apply](#auto-apply)
  - [Catalysts](#catalysts)
- [Stats](#stats)
  - [Tiers](#tiers)
  - [Edit numbers](#edit-numbers)
  - [Pseudo stats](#pseudo-stats)
  - [Weapons and armour](#weapons-and-armour)
  - [Uniques](#uniques)
- [Cheapest sellers](#cheapest-sellers)
- [Compare with a seller's item](#compare-with-a-sellers-item)
- [Currency](#currency)
- [Trade link and rate limit](#trade-link-and-rate-limit)

![Price check of a rare ring](/reference-images/RareCheck.png)

The line at the top shows the exchange rate between divines and your core currency from [poe.ninja](https://poe.ninja), and your league. You can change the core currency and the league in the settings.

## Price

The large number is what the five cheapest sellers ask. A range means they do not agree on one price.

The line below says how far you can trust it. A green dot means enough sellers ask about the same. An orange dot means the price is less certain, for example because few items are for sale or prices differ a lot.

Listings that are far cheaper than the rest are often bait. The window leaves them out of the price and marks them "oddly cheap" in the list.

If nobody sells an item like yours, **Drop the rarest stat** searches again with one stat fewer.

When no stat is ticked, the window asks you to tick the ones that make the item good before it searches. You can change when a search starts by itself in the price check settings.

## Item properties

The labels below the price are the item's class or base type, whether it is corrupted, and properties such as item level, sockets and quality. Click one to turn it on or off. Click the class to switch between the class and the exact base type. To change a number, click it and type, or scroll.

## Item Editor

![Item Editor](/reference-images/itemEditor.png)

Allows adding socketables into equipment or applying catalysts to rings, amulets, and jewels. The **main purpose** of this, is to check if it is worth adding some socketable or catalyst to an item **before** spending the currency on it. With that in mind, it will also display the estimated cost of adding the crafting currency at the top & below the results.

A small icon next to a stat marks one that the editor changed.

### Augments

![augment view](/reference-images/augments.png)

Augments can be viewed in a couple different categories, then able to be applied by selecting an augment and clicking the socket to apply it to. This will update all the stat filters to account for the new modifier. If there is already a socket with an augment, clicking on it with a selected augment will replace the existing one & remove its stats from the filters.

#### Auto-Apply

For certain socketables that are used extremely frequently, you can choose to have them auto-applied to specific item categories, item type (weapon, armour, caster) or all items. The general idea is most martial weapons will, by default, want to socket in Greater Iron Runes, so it can show that DPS without socketing them (useful when IDing random rares). Alternatively, when crafting a lot of one general item, you can auto apply the socketables you plan to use to check if it is good enough to use them on.

![auto apply menu](/reference-images/auto-apply.png)

At the bottom of the item editor is the section for saving currently applied augments. The dropdown can select when category of items these socketables should be applied on, with more narrow ones taking precedence over broader ones (ie, if Martial Weapons has augment A set up and class Swords has augment B, when checking Swords, augment B will be applied instead of augment A).

Clear button will remove the currently saved auto-apply for the category in the dropdown & does not clear the augments in the current editor.

For quickly clearing augments without price checking the specific item, go to the bottom of the price check settings (in the "advanced dropdown") and remove any saved auto-apply entries for the socketables you want to clear.

![remove augment settings](/reference-images/augmentRemoveSettings.png)

### Catalysts

![Item Editor](/reference-images/catalyst.png)

Catalysts can be applied to rings, amulets, and jewels to increase some of the modifiers on them. Since these are applied in common increments, there is a simple selector at the top to choose how much quality to apply, at common breakpoints. The cost calculation for these assumes you are very unlucky and only get 1 quality per catalyst. Statistically for 20 quality this is almost impossible so assume the cost will be less than what is displayed.

## Stats

Each row is a stat from your item. A ticked row is part of the search. Tick only the stats that make the item good, because each extra one finds fewer items.

**Compare stats** folds the list, and shows how many stats are ticked.

### Tiers

A label such as "Tier 3/8" means your modifier is the third best of eight tiers for that base type. A label without the second number means the app does not know how many tiers there are.

Hover over the label to see how your roll compares with the best tier.

### Edit numbers

![The same ring with its numbers open](/reference-images/RareCheckEdit.png)

The app searches for values slightly below yours. Click **Edit numbers** to change them.

- Click an empty box to fill it with your default value.
- Right-click a box to clear it.
- When the number is selected, scroll to change it.

Two switches appear below the rows. **Hidden** shows stats the app leaves out by default. **Mods** shows which modifiers add up to each stat.

### Pseudo stats

A pseudo stat adds up all modifiers of one kind, such as total elemental resistance. It finds more items like yours, because sellers rarely have the exact same mix. Turn this off with "Use Pseudo" in the price check settings.

### Weapons and armour

DPS and defences have their own rows. A label such as "Q 20%" means the app counted the value at that quality, because the trade site does the same.

Elemental DPS lets you pick which elements to include. The trade site has no such filter, so the app excludes items with the other elements. Items with a small amount of another element are missing from the results. Right-click an element to exclude the others without asking for an amount of damage.

### Uniques

![Price check of a unique item](/reference-images/UniqueCheck.png)

With the numbers open, a bar below each stat shows the lowest and highest roll the unique can have, and where yours is.

## Cheapest sellers

The list shows five listings. **Show more** opens the rest. A question mark next to a price means the price comes from the name of a stash tab, not from the item itself.

The clock button chooses which sellers to include: instant buyout, online or offline.

## Compare with a seller's item

![A seller's crossbow compared with yours](/reference-images/CompareListing.png)

Hover over a listing to see the item. When both items have a stat, the number next to it is the seller's value minus yours.

- Green means the seller's item is better.
- Red means yours is better.
- `=` means they are the same.

For some stats lower is better, such as reload time. The colour takes that into account, the sign does not.

A stat without a number is only on the seller's item, or the app cannot tell the difference for certain. DPS and defences are compared at 20% quality.

You can turn this off, or show it only while you hold Shift, in the price check settings.

## Currency

![Price check of a currency item](/reference-images/CurrencyCheck.png)

For currency and other stackable items, the window lists bulk offers. Switch between offers in exalted, divine and chaos orbs above the list. If you have a stack, the price also shows what the whole stack is worth.

## Trade link and rate limit

**Trade** opens the same search on the trade site.

The trade site limits how often anyone may search. When you reach the limit, the app shows a countdown and waits. If a search fails, use **Retry**, or **Browser** to open the trade site.
