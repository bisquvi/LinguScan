CREATE TYPE cardlevel AS ENUM ('NEW', 'LEARNING', 'REVIEW', 'MASTERED');

CREATE TABLE translation_cache (
	id SERIAL NOT NULL,
	source_text VARCHAR NOT NULL,
	source_lang VARCHAR(10) NOT NULL,
	target_lang VARCHAR(10) NOT NULL,
	provider VARCHAR(50) NOT NULL,
	translation TEXT NOT NULL,
	meaning TEXT,
	example TEXT,
	created_at TIMESTAMP WITHOUT TIME ZONE,
	PRIMARY KEY (id),
	CONSTRAINT uq_translation_lookup UNIQUE (source_text, source_lang, target_lang, provider)
);

CREATE TABLE users (
	id SERIAL NOT NULL,
	username VARCHAR NOT NULL UNIQUE,
	password VARCHAR,
	token VARCHAR,
	PRIMARY KEY (id)
);

CREATE TABLE user_sessions (
	id SERIAL NOT NULL,
	user_id INTEGER NOT NULL,
	token_hash VARCHAR(64) NOT NULL UNIQUE,
	created_at TIMESTAMP WITHOUT TIME ZONE NOT NULL,
	expires_at TIMESTAMP WITHOUT TIME ZONE NOT NULL,
	PRIMARY KEY (id),
	FOREIGN KEY(user_id) REFERENCES users (id) ON DELETE CASCADE
);

CREATE TABLE decks (
	id SERIAL NOT NULL,
	name VARCHAR NOT NULL,
	share_id VARCHAR UNIQUE,
	owner_id INTEGER,
	PRIMARY KEY (id),
	FOREIGN KEY(owner_id) REFERENCES users (id) ON DELETE CASCADE
);

CREATE TABLE sentence_decks (
	id SERIAL NOT NULL,
	name VARCHAR NOT NULL,
	owner_id INTEGER,
	PRIMARY KEY (id),
	FOREIGN KEY(owner_id) REFERENCES users (id) ON DELETE CASCADE
);

CREATE TABLE user_settings (
	id SERIAL NOT NULL,
	user_id INTEGER UNIQUE,
	translation_provider VARCHAR(50) DEFAULT 'google_free',
	source_lang VARCHAR(10) DEFAULT 'en',
	target_lang VARCHAR(10) DEFAULT 'tr',
	ocr_engine VARCHAR(20) DEFAULT 'easyocr',
	daily_goal INTEGER DEFAULT 10,
	PRIMARY KEY (id),
	FOREIGN KEY(user_id) REFERENCES users (id) ON DELETE CASCADE
);

CREATE TABLE cards (
	id SERIAL NOT NULL,
	deck_id INTEGER,
	front TEXT NOT NULL,
	back TEXT NOT NULL,
	context TEXT,
	PRIMARY KEY (id),
	FOREIGN KEY(deck_id) REFERENCES decks (id) ON DELETE CASCADE
);

CREATE TABLE quiz_sessions (
	id SERIAL NOT NULL,
	deck_id INTEGER,
	user_id INTEGER,
	quiz_type VARCHAR,
	started_at TIMESTAMP WITHOUT TIME ZONE,
	finished_at TIMESTAMP WITHOUT TIME ZONE,
	total_cards INTEGER,
	correct_answers INTEGER,
	wrong_answers INTEGER,
	accuracy FLOAT,
	PRIMARY KEY (id),
	FOREIGN KEY(deck_id) REFERENCES decks (id) ON DELETE CASCADE,
	FOREIGN KEY(user_id) REFERENCES users (id) ON DELETE CASCADE
);

CREATE TABLE sentence_cards (
	id SERIAL NOT NULL,
	deck_id INTEGER,
	front TEXT NOT NULL,
	back TEXT NOT NULL,
	PRIMARY KEY (id),
	FOREIGN KEY(deck_id) REFERENCES sentence_decks (id) ON DELETE CASCADE
);

CREATE TABLE progress (
	id SERIAL NOT NULL,
	card_id INTEGER UNIQUE,
	interval INTEGER,
	repetitions INTEGER,
	ease_factor FLOAT,
	next_review TIMESTAMP WITHOUT TIME ZONE,
	last_review TIMESTAMP WITHOUT TIME ZONE,
	total_reviews INTEGER,
	correct_reviews INTEGER,
	wrong_reviews INTEGER,
	success_rate FLOAT,
	difficulty_score FLOAT,
	level cardlevel DEFAULT 'NEW',
	PRIMARY KEY (id),
	FOREIGN KEY(card_id) REFERENCES cards (id) ON DELETE CASCADE
);

CREATE TABLE quiz_results (
	id SERIAL NOT NULL,
	session_id INTEGER,
	card_id INTEGER,
	is_correct INTEGER,
	rating VARCHAR,
	reviewed_at TIMESTAMP WITHOUT TIME ZONE,
	PRIMARY KEY (id),
	FOREIGN KEY(session_id) REFERENCES quiz_sessions (id) ON DELETE CASCADE,
	FOREIGN KEY(card_id) REFERENCES cards (id) ON DELETE CASCADE
);

CREATE INDEX ix_user_sessions_user_id ON user_sessions (user_id);
CREATE INDEX ix_user_sessions_expires_at ON user_sessions (expires_at);
CREATE INDEX ix_decks_owner_id ON decks (owner_id);
CREATE INDEX ix_cards_deck_id ON cards (deck_id);
CREATE INDEX ix_sentence_decks_owner_id ON sentence_decks (owner_id);
CREATE INDEX ix_sentence_cards_deck_id ON sentence_cards (deck_id);
CREATE INDEX ix_progress_next_review ON progress (next_review);
CREATE INDEX ix_progress_difficulty_score ON progress (difficulty_score);
CREATE INDEX ix_quiz_sessions_user_id ON quiz_sessions (user_id);
CREATE INDEX ix_quiz_sessions_deck_id ON quiz_sessions (deck_id);
CREATE INDEX ix_quiz_results_session_id ON quiz_results (session_id);
CREATE INDEX ix_quiz_results_card_id ON quiz_results (card_id);
