import type { MatchFormat } from "./types";

export interface TeamLineup {
  batters: string[];
  bowlers: string[];
}

type TeamEntry = TeamLineup | Partial<Record<MatchFormat, TeamLineup>>;

const TEAMS_DATA: Record<string, TeamEntry> = {
  India: {
    T20: {
      batters: [
        "Abhishek Sharma",
        "Sanju Samson",
        "Suryakumar Yadav",
        "Tilak Varma",
        "Hardik Pandya",
        "Rinku Singh",
        "Axar Patel",
        "Washington Sundar",
        "Arshdeep Singh",
        "Varun Chakaravarthy",
        "Jasprit Bumrah",
      ],
      bowlers: [
        "Arshdeep Singh",
        "Jasprit Bumrah",
        "Hardik Pandya",
        "Axar Patel",
        "Varun Chakaravarthy",
      ],
    },
    ODI: {
      batters: [
        "Rohit Sharma",
        "Shubman Gill",
        "Virat Kohli",
        "Shreyas Iyer",
        "KL Rahul",
        "Hardik Pandya",
        "Ravindra Jadeja",
        "Kuldeep Yadav",
        "Mohammed Shami",
        "Jasprit Bumrah",
        "Mohammed Siraj",
      ],
      bowlers: [
        "Jasprit Bumrah",
        "Mohammed Shami",
        "Mohammed Siraj",
        "Hardik Pandya",
        "Ravindra Jadeja",
        "Kuldeep Yadav",
      ],
    },
    TEST: {
      batters: [
        "Yashasvi Jaiswal",
        "KL Rahul",
        "Shubman Gill",
        "Virat Kohli",
        "Rishabh Pant",
        "Ravindra Jadeja",
        "Nitish Kumar Reddy",
        "Ravichandran Ashwin",
        "Akash Deep",
        "Jasprit Bumrah",
        "Mohammed Siraj",
      ],
      bowlers: [
        "Jasprit Bumrah",
        "Mohammed Siraj",
        "Akash Deep",
        "Ravichandran Ashwin",
        "Ravindra Jadeja",
      ],
    },
  },
  Australia: {
    T20: {
      batters: [
        "Travis Head",
        "Mitchell Marsh",
        "Josh Inglis",
        "Glenn Maxwell",
        "Marcus Stoinis",
        "Tim David",
        "Matthew Wade",
        "Pat Cummins",
        "Mitchell Starc",
        "Adam Zampa",
        "Josh Hazlewood",
      ],
      bowlers: [
        "Mitchell Starc",
        "Josh Hazlewood",
        "Pat Cummins",
        "Marcus Stoinis",
        "Adam Zampa",
      ],
    },
    ODI: {
      batters: [
        "Travis Head",
        "Mitchell Marsh",
        "Steve Smith",
        "Marnus Labuschagne",
        "Josh Inglis",
        "Glenn Maxwell",
        "Alex Carey",
        "Pat Cummins",
        "Mitchell Starc",
        "Adam Zampa",
        "Josh Hazlewood",
      ],
      bowlers: [
        "Mitchell Starc",
        "Josh Hazlewood",
        "Pat Cummins",
        "Glenn Maxwell",
        "Adam Zampa",
      ],
    },
    TEST: {
      batters: [
        "Usman Khawaja",
        "Sam Konstas",
        "Marnus Labuschagne",
        "Steve Smith",
        "Travis Head",
        "Mitchell Marsh",
        "Alex Carey",
        "Pat Cummins",
        "Mitchell Starc",
        "Nathan Lyon",
        "Josh Hazlewood",
      ],
      bowlers: [
        "Mitchell Starc",
        "Josh Hazlewood",
        "Pat Cummins",
        "Nathan Lyon",
        "Mitchell Marsh",
      ],
    },
  },
  England: {
    T20: {
      batters: [
        "Phil Salt",
        "Jos Buttler",
        "Will Jacks",
        "Harry Brook",
        "Liam Livingstone",
        "Jacob Bethell",
        "Sam Curran",
        "Jofra Archer",
        "Adil Rashid",
        "Mark Wood",
        "Reece Topley",
      ],
      bowlers: [
        "Jofra Archer",
        "Mark Wood",
        "Sam Curran",
        "Liam Livingstone",
        "Adil Rashid",
      ],
    },
    ODI: {
      batters: [
        "Ben Duckett",
        "Phil Salt",
        "Joe Root",
        "Harry Brook",
        "Jos Buttler",
        "Liam Livingstone",
        "Jamie Smith",
        "Brydon Carse",
        "Jofra Archer",
        "Adil Rashid",
        "Mark Wood",
      ],
      bowlers: [
        "Jofra Archer",
        "Mark Wood",
        "Brydon Carse",
        "Liam Livingstone",
        "Adil Rashid",
      ],
    },
    TEST: {
      batters: [
        "Zak Crawley",
        "Ben Duckett",
        "Ollie Pope",
        "Joe Root",
        "Harry Brook",
        "Ben Stokes",
        "Jamie Smith",
        "Chris Woakes",
        "Gus Atkinson",
        "Mark Wood",
        "Shoaib Bashir",
      ],
      bowlers: [
        "Chris Woakes",
        "Gus Atkinson",
        "Mark Wood",
        "Ben Stokes",
        "Shoaib Bashir",
      ],
    },
  },
  "New Zealand": {
    T20: {
      batters: [
        "Tim Robinson",
        "Devon Conway",
        "Rachin Ravindra",
        "Mark Chapman",
        "Glenn Phillips",
        "Daryl Mitchell",
        "Mitchell Santner",
        "Michael Bracewell",
        "Matt Henry",
        "Lockie Ferguson",
        "Trent Boult",
      ],
      bowlers: [
        "Trent Boult",
        "Lockie Ferguson",
        "Matt Henry",
        "Mitchell Santner",
        "Michael Bracewell",
      ],
    },
    ODI: {
      batters: [
        "Will Young",
        "Devon Conway",
        "Kane Williamson",
        "Rachin Ravindra",
        "Daryl Mitchell",
        "Tom Latham",
        "Glenn Phillips",
        "Mitchell Santner",
        "Matt Henry",
        "Lockie Ferguson",
        "Trent Boult",
      ],
      bowlers: [
        "Trent Boult",
        "Matt Henry",
        "Lockie Ferguson",
        "Mitchell Santner",
        "Rachin Ravindra",
      ],
    },
    TEST: {
      batters: [
        "Tom Latham",
        "Devon Conway",
        "Kane Williamson",
        "Rachin Ravindra",
        "Daryl Mitchell",
        "Tom Blundell",
        "Glenn Phillips",
        "Mitchell Santner",
        "Tim Southee",
        "Matt Henry",
        "William O'Rourke",
      ],
      bowlers: [
        "Tim Southee",
        "Matt Henry",
        "William O'Rourke",
        "Mitchell Santner",
        "Glenn Phillips",
      ],
    },
  },
  "South Africa": {
    T20: {
      batters: [
        "Quinton de Kock",
        "Reeza Hendricks",
        "Aiden Markram",
        "Tristan Stubbs",
        "Heinrich Klaasen",
        "David Miller",
        "Marco Jansen",
        "Keshav Maharaj",
        "Kagiso Rabada",
        "Anrich Nortje",
        "Tabraiz Shamsi",
      ],
      bowlers: [
        "Kagiso Rabada",
        "Anrich Nortje",
        "Marco Jansen",
        "Keshav Maharaj",
        "Tabraiz Shamsi",
      ],
    },
    ODI: {
      batters: [
        "Quinton de Kock",
        "Temba Bavuma",
        "Rassie van der Dussen",
        "Aiden Markram",
        "Heinrich Klaasen",
        "David Miller",
        "Marco Jansen",
        "Keshav Maharaj",
        "Kagiso Rabada",
        "Lungi Ngidi",
        "Tabraiz Shamsi",
      ],
      bowlers: [
        "Kagiso Rabada",
        "Lungi Ngidi",
        "Marco Jansen",
        "Keshav Maharaj",
        "Tabraiz Shamsi",
      ],
    },
    TEST: {
      batters: [
        "Aiden Markram",
        "Tony de Zorzi",
        "Tristan Stubbs",
        "Temba Bavuma",
        "David Bedingham",
        "Kyle Verreynne",
        "Wiaan Mulder",
        "Marco Jansen",
        "Keshav Maharaj",
        "Kagiso Rabada",
        "Dane Paterson",
      ],
      bowlers: [
        "Kagiso Rabada",
        "Marco Jansen",
        "Dane Paterson",
        "Wiaan Mulder",
        "Keshav Maharaj",
      ],
    },
  },
  Pakistan: {
    T20: {
      batters: [
        "Saim Ayub",
        "Mohammad Rizwan",
        "Babar Azam",
        "Fakhar Zaman",
        "Usman Khan",
        "Iftikhar Ahmed",
        "Shadab Khan",
        "Shaheen Afridi",
        "Naseem Shah",
        "Haris Rauf",
        "Abrar Ahmed",
      ],
      bowlers: [
        "Shaheen Afridi",
        "Naseem Shah",
        "Haris Rauf",
        "Shadab Khan",
        "Abrar Ahmed",
      ],
    },
    ODI: {
      batters: [
        "Saim Ayub",
        "Abdullah Shafique",
        "Babar Azam",
        "Mohammad Rizwan",
        "Kamran Ghulam",
        "Salman Ali Agha",
        "Irfan Khan",
        "Shaheen Afridi",
        "Naseem Shah",
        "Haris Rauf",
        "Abrar Ahmed",
      ],
      bowlers: [
        "Shaheen Afridi",
        "Naseem Shah",
        "Haris Rauf",
        "Salman Ali Agha",
        "Abrar Ahmed",
      ],
    },
    TEST: {
      batters: [
        "Abdullah Shafique",
        "Saim Ayub",
        "Shan Masood",
        "Kamran Ghulam",
        "Saud Shakeel",
        "Mohammad Rizwan",
        "Salman Ali Agha",
        "Aamer Jamal",
        "Sajid Khan",
        "Noman Ali",
        "Shaheen Afridi",
      ],
      bowlers: [
        "Shaheen Afridi",
        "Aamer Jamal",
        "Sajid Khan",
        "Noman Ali",
        "Salman Ali Agha",
      ],
    },
  },
  "West Indies": {
    T20: {
      batters: [
        "Brandon King",
        "Johnson Charles",
        "Nicholas Pooran",
        "Roston Chase",
        "Rovman Powell",
        "Andre Russell",
        "Sherfane Rutherford",
        "Romario Shepherd",
        "Akeal Hosein",
        "Alzarri Joseph",
        "Gudakesh Motie",
      ],
      bowlers: [
        "Alzarri Joseph",
        "Akeal Hosein",
        "Gudakesh Motie",
        "Andre Russell",
        "Romario Shepherd",
      ],
    },
    ODI: {
      batters: [
        "Brandon King",
        "Evin Lewis",
        "Keacy Carty",
        "Shai Hope",
        "Sherfane Rutherford",
        "Roston Chase",
        "Romario Shepherd",
        "Gudakesh Motie",
        "Alzarri Joseph",
        "Jayden Seales",
        "Shamar Joseph",
      ],
      bowlers: [
        "Alzarri Joseph",
        "Jayden Seales",
        "Shamar Joseph",
        "Gudakesh Motie",
        "Roston Chase",
      ],
    },
    TEST: {
      batters: [
        "Kraigg Brathwaite",
        "Mikyle Louis",
        "Keacy Carty",
        "Alick Athanaze",
        "Kavem Hodge",
        "Justin Greaves",
        "Joshua Da Silva",
        "Kemar Roach",
        "Alzarri Joseph",
        "Shamar Joseph",
        "Jayden Seales",
      ],
      bowlers: [
        "Kemar Roach",
        "Alzarri Joseph",
        "Shamar Joseph",
        "Jayden Seales",
        "Justin Greaves",
      ],
    },
  },
  "Sri Lanka": {
    T20: {
      batters: [
        "Pathum Nissanka",
        "Kusal Mendis",
        "Kamindu Mendis",
        "Charith Asalanka",
        "Sadeera Samarawickrama",
        "Dasun Shanaka",
        "Wanindu Hasaranga",
        "Maheesh Theekshana",
        "Matheesha Pathirana",
        "Dushmantha Chameera",
        "Dilshan Madushanka",
      ],
      bowlers: [
        "Matheesha Pathirana",
        "Maheesh Theekshana",
        "Wanindu Hasaranga",
        "Dushmantha Chameera",
        "Dilshan Madushanka",
      ],
    },
  },
};

export function getTeamLineup(
  teamName: string,
  format: MatchFormat = "T20"
): TeamLineup {
  const entry = TEAMS_DATA[teamName];

  if (entry) {
    if ("batters" in entry && entry.batters?.length && entry.bowlers?.length) {
      return entry;
    }
    const formatEntry = (entry as Partial<Record<MatchFormat, TeamLineup>>)[
      format
    ];
    if (formatEntry?.batters?.length && formatEntry?.bowlers?.length) {
      return formatEntry;
    }
    const fallbackFormat =
      (entry as Partial<Record<MatchFormat, TeamLineup>>).T20 ||
      (entry as Partial<Record<MatchFormat, TeamLineup>>).ODI ||
      (entry as Partial<Record<MatchFormat, TeamLineup>>).TEST;
    if (fallbackFormat?.batters?.length && fallbackFormat?.bowlers?.length) {
      return fallbackFormat;
    }
  }

  return {
    batters: Array.from({ length: 11 }, (_, i) => `${teamName} Batter ${i + 1}`),
    bowlers: Array.from({ length: 5 }, (_, i) => `${teamName} Bowler ${i + 1}`),
  };
}
