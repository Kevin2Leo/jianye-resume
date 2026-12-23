package db.migration;

import java.sql.Connection;
import java.sql.SQLException;
import java.sql.Statement;

import org.flywaydb.core.api.migration.BaseJavaMigration;
import org.flywaydb.core.api.migration.Context;

/**
 * 将唯一登录标识从邮箱切换为手机号。已有账号缺少可信手机号时保留空值，
 * 由管理员核实后绑定，禁止从简历中的联系方式推断账号归属。
 *
 * @author Kevin2Leo
 * @since 2026-12-23
 */
public class V3__phone_login extends BaseJavaMigration {

    /** MySQL 一次变更完成索引切换，原邮箱、账号主键和简历外键保持不变。 */
    private static final String MYSQL_MIGRATION = """
            ALTER TABLE accounts
                ADD COLUMN phone VARCHAR(11) NULL,
                ADD CONSTRAINT uk_accounts_phone UNIQUE (phone),
                MODIFY COLUMN email VARCHAR(254) NULL,
                DROP INDEX email
            """;

    /** {@inheritDoc} */
    @Override
    public void migrate(Context context) throws SQLException {
        Connection connection = context.getConnection();
        try (Statement statement = connection.createStatement()) {
            if ("H2".equals(connection.getMetaData().getDatabaseProductName())) {
                migrateH2(statement);
            } else {
                statement.execute(MYSQL_MIGRATION);
            }
        }
    }

    /**
     * H2 对 V2 的匿名唯一约束自动命名，需按表和字段查找实际名称。
     *
     * @param statement 当前迁移连接创建的语句
     * @throws SQLException 无法确定或更新原邮箱约束
     */
    private void migrateH2(Statement statement) throws SQLException {
        String constraint;
        try (var result = statement.executeQuery("""
                SELECT constraint_name FROM information_schema.key_column_usage
                WHERE table_schema = CURRENT_SCHEMA AND UPPER(table_name) = 'ACCOUNTS'
                    AND UPPER(column_name) = 'EMAIL'
                """)) {
            if (!result.next()) {
                throw new SQLException("未找到账号邮箱约束");
            }
            constraint = statement.enquoteIdentifier(result.getString(1), true);
        }
        statement.execute("ALTER TABLE accounts DROP CONSTRAINT " + constraint);
        statement.execute("ALTER TABLE accounts ALTER COLUMN email DROP NOT NULL");
        statement.execute("ALTER TABLE accounts ADD COLUMN phone VARCHAR(11)");
        statement.execute("ALTER TABLE accounts ADD CONSTRAINT uk_accounts_phone UNIQUE (phone)");
    }
}
