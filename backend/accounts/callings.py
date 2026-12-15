"""Common Church callings a young single adult may hold (decision 068).

Grouped for the picker. Keys are stored on User.calling; never rename one, only add.
"""

NONE = "none"

GROUPS = [
    ("", [(NONE, "No calling right now")]),
    ("Young single adults", [
        ("ysa_rep", "Ward YSA representative"),
        ("ysa_leader", "Ward YSA leader"),
        ("stake_ysa_committee", "Stake YSA committee member"),
        ("institute_council", "Institute council member"),
        ("activities", "Activities committee member"),
    ]),
    ("Ward or branch leadership", [
        ("bishop", "Bishop"),
        ("bishopric_counselor", "Bishopric counselor"),
        ("branch_president", "Branch president"),
        ("branch_counselor", "Branch presidency counselor"),
        ("clerk", "Ward or branch clerk"),
        ("assistant_clerk", "Assistant clerk"),
        ("exec_secretary", "Executive secretary"),
    ]),
    ("Elders quorum", [
        ("eq_president", "Elders quorum president"),
        ("eq_counselor", "Elders quorum counselor"),
        ("eq_secretary", "Elders quorum secretary"),
        ("eq_teacher", "Elders quorum teacher"),
        ("ministering_secretary", "Ministering secretary"),
    ]),
    ("Relief Society", [
        ("rs_president", "Relief Society president"),
        ("rs_counselor", "Relief Society counselor"),
        ("rs_secretary", "Relief Society secretary"),
        ("rs_teacher", "Relief Society teacher"),
    ]),
    ("Youth", [
        ("yw_president", "Young Women president"),
        ("yw_counselor", "Young Women counselor"),
        ("yw_adviser", "Young Women class adviser"),
        ("ap_adviser", "Aaronic Priesthood quorum adviser"),
        ("youth_specialist", "Youth specialist"),
    ]),
    ("Primary", [
        ("primary_president", "Primary president"),
        ("primary_counselor", "Primary counselor"),
        ("primary_teacher", "Primary teacher"),
        ("nursery", "Nursery leader"),
        ("primary_music", "Primary music leader"),
    ]),
    ("Sunday School", [
        ("ss_president", "Sunday School president"),
        ("ss_counselor", "Sunday School counselor"),
        ("ss_teacher", "Sunday School teacher"),
    ]),
    ("Seminary and institute", [
        ("seminary_teacher", "Seminary teacher"),
        ("institute_teacher", "Institute teacher"),
    ]),
    ("Missionary, temple and family history", [
        ("mission_leader", "Ward mission leader"),
        ("ward_missionary", "Ward missionary"),
        ("service_missionary", "Service missionary"),
        ("tfh_leader", "Temple and family history leader"),
        ("tfh_consultant", "Temple and family history consultant"),
        ("temple_worker", "Temple worker"),
    ]),
    ("Music", [
        ("music_leader", "Music leader (chorister)"),
        ("organist", "Organist or pianist"),
        ("choir_director", "Choir director"),
        ("choir_member", "Choir member"),
    ]),
    ("Stake", [
        ("stake_president", "Stake president"),
        ("stake_counselor", "Stake presidency counselor"),
        ("high_councilor", "High councilor"),
        ("stake_clerk", "Stake clerk or executive secretary"),
        ("stake_auxiliary", "Stake auxiliary presidency or board"),
    ]),
    ("Other", [
        ("communication", "Communication specialist"),
        ("self_reliance", "Self-reliance specialist"),
        ("emergency", "Emergency preparedness specialist"),
        ("building", "Building representative"),
        ("other", "Other calling"),
    ]),
]

CHOICES = [c for _, items in GROUPS for c in items]
