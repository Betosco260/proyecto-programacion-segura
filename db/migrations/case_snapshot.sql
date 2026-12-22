ALTER TABLE submissions ADD COLUMN IF NOT EXISTS case_snapshot JSON NULL;

UPDATE submissions s JOIN cases c ON c.id = s.case_id
SET s.case_snapshot = JSON_OBJECT(
  'title', c.title,
  'stride', c.stride,
  'language', c.language,
  'timeout_seconds', c.timeout_seconds,
  'init_script', c.init_script,
  'validation_input', c.validation_input,
  'expected_output', c.expected_output,
  'sanitize_script', c.sanitize_script,
  'final_script', c.final_script
)
WHERE s.case_snapshot IS NULL;

ALTER TABLE submissions MODIFY case_snapshot JSON NOT NULL;
