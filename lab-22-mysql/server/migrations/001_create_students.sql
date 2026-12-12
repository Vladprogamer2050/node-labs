-- +up
CREATE TABLE IF NOT EXISTS students (
  id INT NOT NULL AUTO_INCREMENT,
  name VARCHAR(100) NOT NULL,
  group_name VARCHAR(20) NOT NULL,
  course INT NOT NULL,
  grade DECIMAL(3,2) NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_students_name_group (name, group_name),
  KEY idx_students_group (group_name),
  KEY idx_students_course (course),
  KEY idx_students_grade (grade)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- The table may already exist without the unique key (created by task 2),
-- so add it conditionally. MySQL has no ADD UNIQUE IF NOT EXISTS.
SET @has_unique := (
  SELECT COUNT(*) FROM information_schema.STATISTICS
  WHERE TABLE_SCHEMA = DATABASE()
    AND TABLE_NAME = 'students'
    AND INDEX_NAME = 'uq_students_name_group'
);
SET @ddl := IF(
  @has_unique = 0,
  'ALTER TABLE students ADD UNIQUE KEY uq_students_name_group (name, group_name)',
  'SELECT 1'
);
PREPARE stmt FROM @ddl;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

-- +down
DROP TABLE IF EXISTS students;
