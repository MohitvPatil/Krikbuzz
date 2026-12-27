export const SCHEMA_STATEMENTS: string[] = [
  `CREATE TABLE users (
    id VARCHAR2(36) PRIMARY KEY,
    email VARCHAR2(255) NOT NULL UNIQUE,
    password_hash VARCHAR2(255) NOT NULL,
    name VARCHAR2(120) NOT NULL,
    role VARCHAR2(20) DEFAULT 'fan' NOT NULL CHECK (role IN ('fan', 'admin')),
    created_at TIMESTAMP WITH TIME ZONE DEFAULT SYSTIMESTAMP NOT NULL
  )`,

  `CREATE TABLE matches (
    id VARCHAR2(64) PRIMARY KEY,
    title VARCHAR2(200) NOT NULL,
    format VARCHAR2(10) DEFAULT 'T20' NOT NULL CHECK (format IN ('T20', 'ODI', 'TEST')),
    innings_limit NUMBER(2) DEFAULT 2 NOT NULL,
    team_a VARCHAR2(80) NOT NULL,
    team_a_short VARCHAR2(12) NOT NULL,
    team_b VARCHAR2(80) NOT NULL,
    team_b_short VARCHAR2(12) NOT NULL,
    overs_limit NUMBER(3) DEFAULT 20 NOT NULL,
    status VARCHAR2(20) DEFAULT 'live' NOT NULL CHECK (status IN ('upcoming', 'live', 'completed')),
    current_cycle NUMBER(10) DEFAULT 1 NOT NULL,
    last_seq NUMBER(12) DEFAULT 0 NOT NULL,
    venue VARCHAR2(200),
    scheduled_at VARCHAR2(40),
    created_at TIMESTAMP WITH TIME ZONE DEFAULT SYSTIMESTAMP NOT NULL
  )`,

  `ALTER TABLE matches ADD (format VARCHAR2(10) DEFAULT 'T20' NOT NULL)`,

  `ALTER TABLE matches ADD (innings_limit NUMBER(2) DEFAULT 2 NOT NULL)`,

  `ALTER TABLE matches ADD (scheduled_at VARCHAR2(40))`,

  `CREATE TABLE balls (
    id VARCHAR2(36) PRIMARY KEY,
    match_id VARCHAR2(64) NOT NULL REFERENCES matches(id),
    seq NUMBER(12) NOT NULL,
    cycle_id NUMBER(10) DEFAULT 1 NOT NULL,
    innings NUMBER(2) NOT NULL,
    over_num NUMBER(3) NOT NULL,
    ball_in_over NUMBER(2) NOT NULL,
    batsman VARCHAR2(100) NOT NULL,
    non_striker VARCHAR2(100) NOT NULL,
    bowler VARCHAR2(100) NOT NULL,
    runs_bat NUMBER(2) DEFAULT 0 NOT NULL,
    extras_type VARCHAR2(20) DEFAULT 'none' NOT NULL CHECK (extras_type IN ('none', 'wide', 'noball', 'bye', 'legbye')),
    extras_runs NUMBER(2) DEFAULT 0 NOT NULL,
    total_runs NUMBER(2) NOT NULL,
    is_legal NUMBER(1) DEFAULT 1 NOT NULL CHECK (is_legal IN (0, 1)),
    is_wicket NUMBER(1) DEFAULT 0 NOT NULL CHECK (is_wicket IN (0, 1)),
    wicket_type VARCHAR2(40),
    dismissed_player VARCHAR2(100),
    batting_team VARCHAR2(80) NOT NULL,
    bowling_team VARCHAR2(80) NOT NULL,
    commentary CLOB,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT SYSTIMESTAMP NOT NULL,
    CONSTRAINT uq_balls_match_seq UNIQUE (match_id, seq)
  )`,

  `CREATE INDEX idx_balls_match_cycle_seq ON balls(match_id, cycle_id, seq)`,

  `CREATE TABLE predictions (
    id VARCHAR2(36) PRIMARY KEY,
    match_id VARCHAR2(64) NOT NULL REFERENCES matches(id),
    cycle_id NUMBER(10) DEFAULT 1 NOT NULL,
    user_id VARCHAR2(36) NOT NULL REFERENCES users(id),
    innings NUMBER(2) NOT NULL,
    over_num NUMBER(3) NOT NULL,
    bucket VARCHAR2(10) NOT NULL CHECK (bucket IN ('0-5', '6-10', '11+')),
    status VARCHAR2(20) DEFAULT 'pending' NOT NULL CHECK (status IN ('pending', 'scored')),
    actual_runs NUMBER(3),
    points_awarded NUMBER(3) DEFAULT 0 NOT NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT SYSTIMESTAMP NOT NULL,
    CONSTRAINT uq_pred_user_over UNIQUE (match_id, cycle_id, user_id, innings, over_num)
  )`,

  `CREATE INDEX idx_pred_match_over ON predictions(match_id, cycle_id, innings, over_num)`,

  `CREATE TABLE chat_messages (
    id VARCHAR2(36) PRIMARY KEY,
    match_id VARCHAR2(64) NOT NULL REFERENCES matches(id),
    user_id VARCHAR2(36) NOT NULL REFERENCES users(id),
    user_name VARCHAR2(120) NOT NULL,
    text VARCHAR2(500) NOT NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT SYSTIMESTAMP NOT NULL
  )`,

  `CREATE INDEX idx_chat_match_time ON chat_messages(match_id, created_at DESC)`,

  `CREATE TABLE innings_summaries (
    id VARCHAR2(36) PRIMARY KEY,
    match_id VARCHAR2(64) NOT NULL REFERENCES matches(id),
    cycle_id NUMBER(10) DEFAULT 1 NOT NULL,
    innings NUMBER(2) NOT NULL,
    summary_json CLOB NOT NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT SYSTIMESTAMP NOT NULL,
    CONSTRAINT uq_innings_summary UNIQUE (match_id, cycle_id, innings)
  )`,

  `CREATE TABLE push_subscriptions (
    id VARCHAR2(36) PRIMARY KEY,
    user_id VARCHAR2(36) REFERENCES users(id),
    endpoint VARCHAR2(1000) NOT NULL UNIQUE,
    p256dh VARCHAR2(255) NOT NULL,
    auth VARCHAR2(255) NOT NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT SYSTIMESTAMP NOT NULL
  )`,
];
