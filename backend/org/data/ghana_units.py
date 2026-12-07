"""Stakes and districts of The Church of Jesus Christ of Latter-day Saints in Ghana, grouped by Ghana's
administrative region. Source: Wikipedia, "The Church of Jesus Christ of Latter-day Saints in Ghana", unit table
"as of July 2026" (read 7 Dec 2026), 32 stakes and 14 districts. The region is worked out from the unit's town.
Ward and branch names are not published, so leaders add them in /admin/ (Org → Stakes → a stake)."""

STAKE, DISTRICT = "stake", "district"

UNITS = {
    "Greater Accra": [
        ("Accra Ghana Adenta Stake", STAKE),
        ("Accra Ghana Christiansborg Stake", STAKE),
        ("Accra Ghana Kaneshie Stake", STAKE),
        ("Accra Ghana Lartebiokorshie Stake", STAKE),
        ("Accra Ghana Madina Stake", STAKE),
        ("Accra Ghana Ofankor Stake", STAKE),
        ("Accra Ghana Tesano Stake", STAKE),
        ("Ashaiman Ghana Stake", STAKE),
        ("Ashaiman Ghana Bethlehem Stake", STAKE),
        ("Tema Ghana Stake", STAKE),
        ("Teshie Ghana Stake", STAKE),
    ],
    "Central": [
        ("Abura Ghana Stake", STAKE),
        ("Accra Ghana Kasoa Stake", STAKE),  # Kasoa is in the Central Region
        ("Assin Foso Ghana Stake", STAKE),
        ("Assin Foso Ghana South Stake", STAKE),
        ("Cape Coast Ghana Stake", STAKE),
        ("Mankessim Ghana District", DISTRICT),
        ("Swedru Ghana Stake", STAKE),
        ("Twifu Praso Ghana District", DISTRICT),
        ("Winneba Ghana Stake", STAKE),
        ("Yamoransa Ghana Stake", STAKE),
    ],
    "Eastern": [
        ("Abomosu Ghana Stake", STAKE),
        ("Asamankese Ghana Stake", STAKE),
        ("Koforidua Ghana Stake", STAKE),
        ("Kpong Ghana Stake", STAKE),
        ("Oda Ghana District", DISTRICT),
    ],
    "Western": [
        ("Axim Ghana District", DISTRICT),
        ("Mpintsin Ghana Stake", STAKE),
        ("Sofokrom Ghana Stake", STAKE),
        ("Takoradi Ghana Stake", STAKE),
        ("Tarkwa Ghana District", DISTRICT),
    ],
    "Western North": [
        ("Bibiani Ghana District", DISTRICT),
    ],
    "Volta": [
        ("Dzodze Ghana District", DISTRICT),
        ("Ho Ghana District", DISTRICT),
    ],
    "Ashanti": [
        ("Effiduasi Ghana District", DISTRICT),
        ("Ejisu Ghana Stake", STAKE),
        ("Kumasi Ghana Bantama Stake", STAKE),
        ("Kumasi Ghana Dichemso Stake", STAKE),
        ("Kumasi Ghana Konongo Stake", STAKE),
        ("Kumasi Ghana Suame Stake", STAKE),
        ("Kumasi Ghana University Stake", STAKE),
        ("Mampong Ghana District", DISTRICT),  # Ashanti Mampong (Kumasi mission)
        ("Obuasi Ghana District", DISTRICT),
    ],
    "Bono": [
        ("Sunyani Ghana District", DISTRICT),
    ],
    "Bono East": [
        ("Techiman Ghana District", DISTRICT),
    ],
    "Northern": [
        ("Tamale Ghana District", DISTRICT),
    ],
}

# Names the demo data used for units that are in the list above under their official names.
RENAMES = {"Christiansborg": "Accra Ghana Christiansborg Stake"}
