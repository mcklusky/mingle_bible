/** Come, Follow Me—For Home and Church: New Testament 2027. Weekly schedule (week, Monday, Sunday, title, reading),
 *  copied from the reading list published with the manual. shortcut: one year only; add the 2028 list before 2028-01. */
const WEEKS: [number, string, string, string, string][] = [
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

export type CfmWeek = { week: number; start: string; end: string; title: string; reading: string; url: string; upcoming: boolean };

export const HANDBOOK_URL = "https://www.churchofjesuschrist.org/study/manual/general-handbook?lang=eng";

/** Today's date on this phone, as YYYY-MM-DD. */
export const localDay = (d = new Date()) => d.toLocaleDateString("en-CA");

/** This week's lesson; before the year starts, the first one (marked upcoming); after it ends, null. */
export function cfmWeek(day = localDay()): CfmWeek | null {
  const row = WEEKS.find(([, start, end]) => start <= day && day <= end) ?? (day < WEEKS[0][1] ? WEEKS[0] : undefined);
  if (!row) return null;
  const [week, start, end, title, reading] = row;
  return {
    week, start, end, title, reading, upcoming: day < start,
    url: `https://www.churchofjesuschrist.org/study/manual/come-follow-me-for-home-and-church-new-testament-2027/${String(week).padStart(2, "0")}?lang=eng`,
  };
}

/** "28 Dec – 3 Jan" */
export function weekDates(w: CfmWeek) {
  const f = (s: string) => new Date(`${s}T12:00:00`).toLocaleDateString("en-GB", { day: "numeric", month: "short" });
  return `${f(w.start)} – ${f(w.end)}`;
}
