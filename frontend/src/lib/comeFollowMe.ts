/** Come, Follow Me—For Home and Church weekly schedules (week, Monday, Sunday, title, reading), copied from the
 *  published reading lists. shortcut: 2026 and 2027 only; add the 2028 list before 2028-01. */
type Week = [number, string, string, string, string];

const OT_2026: Week[] = [
  [1, "2025-12-29", "2026-01-04", "The First Testament of Jesus Christ", "Introduction to the Old Testament"],
  [2, "2026-01-05", "2026-01-11", "“This Is My Work and My Glory”", "Moses 1; Abraham 3"],
  [3, "2026-01-12", "2026-01-18", "“In the Beginning God Created the Heaven and the Earth”", "Genesis 1–2; Moses 2–3; Abraham 4–5"],
  [4, "2026-01-19", "2026-01-25", "The Fall of Adam and Eve", "Genesis 3–4; Moses 4–5"],
  [5, "2026-01-26", "2026-02-01", "“Teach These Things Freely unto Your Children”", "Genesis 5; Moses 6"],
  [6, "2026-02-02", "2026-02-08", "“The Lord Called His People Zion”", "Moses 7"],
  [7, "2026-02-09", "2026-02-15", "“Noah Found Grace in the Eyes of the Lord”", "Genesis 6–11; Moses 8"],
  [8, "2026-02-16", "2026-02-22", "“To Be a Greater Follower of Righteousness”", "Genesis 12–17; Abraham 1–2"],
  [9, "2026-02-23", "2026-03-01", "“Is Any Thing Too Hard for the Lord?”", "Genesis 18–23"],
  [10, "2026-03-02", "2026-03-08", "“Let God Prevail”", "Genesis 24–33"],
  [11, "2026-03-09", "2026-03-15", "“The Lord Was with Joseph”", "Genesis 37–41"],
  [12, "2026-03-16", "2026-03-22", "“God Meant It unto Good”", "Genesis 42–50"],
  [13, "2026-03-23", "2026-03-29", "“I Have Remembered My Covenant”", "Exodus 1–6"],
  [14, "2026-03-30", "2026-04-05", "“He Will Swallow Up Death in Victory”", "Easter"],
  [15, "2026-04-06", "2026-04-12", "“Remember This Day, in Which Ye Came Out from Egypt”", "Exodus 7–13"],
  [16, "2026-04-13", "2026-04-19", "“Stand Still, and See the Salvation of the Lord”", "Exodus 14–18"],
  [17, "2026-04-20", "2026-04-26", "“All That the Lord Hath Spoken We Will Do”", "Exodus 19–20; 24; 31–34"],
  [18, "2026-04-27", "2026-05-03", "“Holiness to the Lord”", "Exodus 35–40; Leviticus 1; 4; 16; 19"],
  [19, "2026-05-04", "2026-05-10", "“Rebel Not Ye against the Lord, Neither Fear”", "Numbers 11–14; 20–24"],
  [20, "2026-05-11", "2026-05-17", "“Beware Lest Thou Forget the Lord”", "Deuteronomy 6–8; 15; 18; 29–30; 34"],
  [21, "2026-05-18", "2026-05-24", "“Be Strong and of a Good Courage”", "Joshua 1–8; 23–24"],
  [22, "2026-05-25", "2026-05-31", "“The Lord Raised Up a Deliverer”", "Judges 2–4; 6–8; 13–16"],
  [23, "2026-06-01", "2026-06-07", "“My Heart Rejoiceth in the Lord”", "Ruth; 1 Samuel 1–3"],
  [24, "2026-06-08", "2026-06-14", "“The Lord Looketh on the Heart”", "1 Samuel 8–10; 13; 15–16"],
  [25, "2026-06-15", "2026-06-21", "“The Battle Is the Lord’s”", "1 Samuel 17–18; 24–26; 2 Samuel 5–7"],
  [26, "2026-06-22", "2026-06-28", "“Hear Thou in Heaven Their Prayer”", "2 Samuel 11–12; 1 Kings 3; 6–9; 11"],
  [27, "2026-06-29", "2026-07-05", "“If the Lord Be God, Follow Him”", "1 Kings 12–13; 17–22"],
  [28, "2026-07-06", "2026-07-12", "“There Is a Prophet in Israel”", "2 Kings 2–7"],
  [29, "2026-07-13", "2026-07-19", "“He Trusted in the Lord God of Israel”", "2 Kings 16–25"],
  [30, "2026-07-20", "2026-07-26", "“Our Eyes Are upon Thee”", "2 Chronicles 14–20; 26; 30"],
  [31, "2026-07-27", "2026-08-02", "“I Am Doing a Great Work”", "Ezra 1; 3–7; Nehemiah 2; 4–6; 8"],
  [32, "2026-08-03", "2026-08-09", "“Thou Art Come … for Such a Time as This”", "Esther"],
  [33, "2026-08-10", "2026-08-16", "“Yet Will I Trust in Him”", "Job 1–3; 12–14; 19; 21–24; 38–40; 42"],
  [34, "2026-08-17", "2026-08-23", "“The Lord Is My Shepherd”", "Psalms 1–2; 8; 19–33; 40; 46"],
  [35, "2026-08-24", "2026-08-30", "“I Will Declare What He Hath Done for My Soul”", "Psalms 49–51; 61–66; 69–72; 77–78; 85–86"],
  [36, "2026-08-31", "2026-09-06", "“Let Every Thing That Hath Breath Praise the Lord”", "Psalms 102–103; 110; 116–119; 127–128; 135–139; 146–150"],
  [37, "2026-09-07", "2026-09-13", "“Incline Thine Ear unto Wisdom”", "Proverbs 1–4; 15–16; 22; 31; Ecclesiastes 1–3; 11–12"],
  [38, "2026-09-14", "2026-09-20", "“God Is My Salvation”", "Isaiah 1–12"],
  [39, "2026-09-21", "2026-09-27", "“A Marvelous Work and a Wonder”", "Isaiah 13–14; 24–30; 35"],
  [40, "2026-09-28", "2026-10-04", "“Comfort Ye My People”", "Isaiah 40–49"],
  [41, "2026-10-05", "2026-10-11", "“He Hath Borne Our Griefs, and Carried Our Sorrows”", "Isaiah 50–57"],
  [42, "2026-10-12", "2026-10-18", "“The Redeemer Shall Come to Zion”", "Isaiah 58–66"],
  [43, "2026-10-19", "2026-10-25", "“Before I Formed Thee in the Belly I Knew Thee”", "Jeremiah 1–3; 7; 16–18; 20"],
  [44, "2026-10-26", "2026-11-01", "“I Will Turn Their Mourning into Joy”", "Jeremiah 31–33; 36–38; Lamentations 1; 3"],
  [45, "2026-11-02", "2026-11-08", "“A New Spirit Will I Put within You”", "Ezekiel 1–3; 33–34; 36–37; 47"],
  [46, "2026-11-09", "2026-11-15", "“There Is No Other God That Can Deliver”", "Daniel 1–7"],
  [47, "2026-11-16", "2026-11-22", "“I Will Love Them Freely”", "Hosea 1–6; 10–14; Joel"],
  [48, "2026-11-23", "2026-11-29", "“Seek the Lord, and Ye Shall Live”", "Amos; Obadiah; Jonah"],
  [49, "2026-11-30", "2026-12-06", "“He Delighteth in Mercy”", "Jonah; Micah"],
  [50, "2026-12-07", "2026-12-13", "“Holiness unto the Lord”", "Haggai 1–2; Zechariah 1–3; 7–14"],
  [51, "2026-12-14", "2026-12-20", "“I Have Loved You, Saith the Lord”", "Malachi 1–4"],
  [52, "2026-12-21", "2026-12-27", "“We Have Waited for Him, and He Will Save Us”", "Christmas"],
];

const NT_2027: Week[] = [
  [1, "2026-12-28", "2027-01-03", "“Be It unto Me According to Thy Word”", "Matthew 1; Luke 1"],
  [2, "2027-01-04", "2027-01-10", "“We Have Come to Worship Him”", "Matthew 2; Luke 2"],
  [3, "2027-01-11", "2027-01-17", "“We Have Found the Messiah”", "John 1"],
  [4, "2027-01-18", "2027-01-24", "“Prepare Ye the Way of the Lord”", "Matthew 3; Mark 1; Luke 3"],
  [5, "2027-01-25", "2027-01-31", "“The Spirit of the Lord Is upon Me”", "Matthew 4; Luke 4–5"],
  [6, "2027-02-01", "2027-02-07", "“Ye Must Be Born Again”", "John 2–4"],
  [7, "2027-02-08", "2027-02-14", "“Blessed Are Ye”", "Matthew 5; Luke 6"],
  [8, "2027-02-15", "2027-02-21", "“He Taught Them as One Having Authority”", "Matthew 6–7"],
  [9, "2027-02-22", "2027-02-28", "“Thy Faith Hath Saved Thee”", "Matthew 8; Mark 2–4; Luke 7"],
  [10, "2027-03-01", "2027-03-07", "“These Twelve Jesus Sent Forth”", "Matthew 9–10; Mark 5; Luke 9"],
  [11, "2027-03-08", "2027-03-14", "“I Will Give You Rest”", "Matthew 11–12; Luke 11"],
  [12, "2027-03-15", "2027-03-21", "“What Is the Kingdom of God Like?”", "Matthew 13; Luke 8; 13"],
  [13, "2027-03-22", "2027-03-28", "“O Grave, Where Is Thy Victory?”", "Easter"],
  [14, "2027-03-29", "2027-04-04", "“Be Not Afraid”", "Matthew 14; Mark 6; John 5–6"],
  [15, "2027-04-05", "2027-04-11", "“Thou Art the Christ”", "Matthew 15–17; Mark 7–9"],
  [16, "2027-04-12", "2027-04-18", "“What Shall I Do to Inherit Eternal Life?”", "Matthew 18; Luke 10"],
  [17, "2027-04-19", "2027-04-25", "“I Am the Good Shepherd”", "John 7–10"],
  [18, "2027-04-26", "2027-05-02", "“Rejoice with Me; for I Have Found My Sheep Which Was Lost”", "Luke 12–17; John 11"],
  [19, "2027-05-03", "2027-05-09", "“What Lack I Yet?”", "Matthew 19–20; Mark 10; Luke 18"],
  [20, "2027-05-10", "2027-05-16", "“Behold, Thy King Cometh”", "Matthew 21–23; Mark 11; Luke 19–20; John 12"],
  [21, "2027-05-17", "2027-05-23", "“The Son of Man Shall Come”", "Joseph Smith—Matthew 1; Matthew 24–25; Mark 12–13; Luke 21"],
  [22, "2027-05-24", "2027-05-30", "“In Remembrance”", "Matthew 26; Mark 14; John 13"],
  [23, "2027-05-31", "2027-06-06", "“Continue Ye in My Love”", "John 14–17"],
  [24, "2027-06-07", "2027-06-13", "“Not My Will, but Thine, Be Done”", "Luke 22; John 18"],
  [25, "2027-06-14", "2027-06-20", "“It Is Finished”", "Matthew 27; Mark 15; Luke 23; John 19"],
  [26, "2027-06-21", "2027-06-27", "“He Is Risen”", "Matthew 28; Mark 16; Luke 24; John 20–21"],
  [27, "2027-06-28", "2027-07-04", "“Ye Shall Be Witnesses unto Me”", "Acts 1–5"],
  [28, "2027-07-05", "2027-07-11", "“What Wilt Thou Have Me to Do?”", "Acts 6–9"],
  [29, "2027-07-12", "2027-07-18", "“The Word of God Grew and Multiplied”", "Acts 10–15"],
  [30, "2027-07-19", "2027-07-25", "“The Lord Had Called Us for to Preach the Gospel”", "Acts 16–21"],
  [31, "2027-07-26", "2027-08-01", "“Be of Good Cheer … : Thou Hast Testified of Me”", "Acts 22–28"],
  [32, "2027-08-02", "2027-08-08", "“The Power of God unto Salvation”", "Romans 1–6"],
  [33, "2027-08-09", "2027-08-15", "“Overcome Evil with Good”", "Romans 7–16"],
  [34, "2027-08-16", "2027-08-22", "“Be Perfectly Joined Together”", "1 Corinthians 1–7"],
  [35, "2027-08-23", "2027-08-29", "“Ye Are the Body of Christ”", "1 Corinthians 8–13"],
  [36, "2027-08-30", "2027-09-05", "“In Christ Shall All Be Made Alive”", "1 Corinthians 14–16"],
  [37, "2027-09-06", "2027-09-12", "“Be Ye Reconciled to God”", "2 Corinthians 1–7"],
  [38, "2027-09-13", "2027-09-19", "“God Loveth a Cheerful Giver”", "2 Corinthians 8–13"],
  [39, "2027-09-20", "2027-09-26", "“Walk in the Spirit”", "Galatians"],
  [40, "2027-09-27", "2027-10-03", "“Gather Together in One All Things in Christ”", "Ephesians"],
  [41, "2027-10-04", "2027-10-10", "“I Can Do All Things through Christ Which Strengtheneth Me”", "Philippians; Colossians"],
  [42, "2027-10-11", "2027-10-17", "“Perfect That Which Is Lacking in Your Faith”", "1 and 2 Thessalonians"],
  [43, "2027-10-18", "2027-10-24", "“Be Thou an Example of the Believers”", "1 and 2 Timothy; Titus; Philemon"],
  [44, "2027-10-25", "2027-10-31", "“Come Boldly unto the Throne of Grace”", "Hebrews 1–6"],
  [45, "2027-11-01", "2027-11-07", "“An High Priest of Good Things to Come”", "Hebrews 7–13"],
  [46, "2027-11-08", "2027-11-14", "“Be Ye Doers of the Word, and Not Hearers Only”", "James"],
  [47, "2027-11-15", "2027-11-21", "“Rejoice with Joy Unspeakable and Full of Glory”", "1 and 2 Peter"],
  [48, "2027-11-22", "2027-11-28", "“God Is Love”", "1–3 John; Jude"],
  [49, "2027-11-29", "2027-12-05", "“Glory, and Power, Be unto … the Lamb for Ever”", "Revelation 1–5"],
  [50, "2027-12-06", "2027-12-12", "“They Overcame … by the Blood of the Lamb”", "Revelation 6–14"],
  [51, "2027-12-13", "2027-12-19", "“He That Overcometh Shall Inherit All Things”", "Revelation 15–22"],
  [52, "2027-12-20", "2027-12-26", "“Good Tidings of Great Joy”", "Christmas"],
];

const YEARS = [
  { manual: "come-follow-me-for-home-and-church-old-testament-2026", weeks: OT_2026 },
  { manual: "come-follow-me-for-home-and-church-new-testament-2027", weeks: NT_2027 },
];

export type CfmWeek = { week: number; start: string; end: string; title: string; reading: string; url: string; upcoming: boolean };

export const HANDBOOK_URL = "https://www.churchofjesuschrist.org/study/manual/general-handbook?lang=eng";

/** Today's date on this phone, as YYYY-MM-DD. */
export const localDay = (d = new Date()) => d.toLocaleDateString("en-CA");

/** This week's lesson; before the first year starts, its first week (marked upcoming); after the last, null. */
export function cfmWeek(day = localDay()): CfmWeek | null {
  for (const { manual, weeks } of YEARS) {
    const row = weeks.find(([, start, end]) => start <= day && day <= end);
    if (!row) continue;
    const [week, start, end, title, reading] = row;
    return { week, start, end, title, reading, upcoming: false,
      url: `https://www.churchofjesuschrist.org/study/manual/${manual}/${String(week).padStart(2, "0")}?lang=eng` };
  }
  const first = YEARS[0];
  if (day >= first.weeks[0][1]) return null;
  const [week, start, end, title, reading] = first.weeks[0];
  return { week, start, end, title, reading, upcoming: true, url: `https://www.churchofjesuschrist.org/study/manual/${first.manual}/01?lang=eng` };
}

/** "28 Dec – 3 Jan" */
export function weekDates(w: CfmWeek) {
  const f = (s: string) => new Date(`${s}T12:00:00`).toLocaleDateString("en-GB", { day: "numeric", month: "short" });
  return `${f(w.start)} – ${f(w.end)}`;
}
