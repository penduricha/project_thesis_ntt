plugins {
	java
	id("org.springframework.boot") version "3.3.5"
	id("io.spring.dependency-management") version "1.1.7"
}

group = "com.example"
version = "0.0.1-SNAPSHOT"

java {
	toolchain {
		languageVersion = JavaLanguageVersion.of(21)
	}
}

repositories {
	mavenCentral()
}

val jjwtVersion = "0.12.6"

dependencies {
	implementation("org.springframework.boot:spring-boot-starter-validation")

	// Web, Security & Observability
	implementation("org.springframework.boot:spring-boot-starter-web")
	implementation("org.springframework.boot:spring-boot-starter-security")
	implementation("org.springframework.boot:spring-boot-starter-actuator")
	// WebSocket cho chat (kênh báo sự kiện realtime)
	implementation("org.springframework.boot:spring-boot-starter-websocket")

	// Database & JPA
	implementation("org.springframework.boot:spring-boot-starter-data-jpa")
	runtimeOnly("org.mariadb.jdbc:mariadb-java-client")
	// Migration có version (thay cho việc tin ddl-auto=update). Từ Flyway 8.2/10.x, MySQL và
	// MariaDB KHÔNG còn nằm trong flyway-core: thiếu flyway-mysql thì lỗi
	// "Unsupported Database: MariaDB ...". Version do Spring Boot 3.3.5 BOM quản lý (Flyway 10.10.0).
	implementation("org.flywaydb:flyway-core")
	runtimeOnly("org.flywaydb:flyway-mysql")

	// Redis (JWT session store, UI cache, 2FA/chat Lua rate limiters)
	implementation("org.springframework.boot:spring-boot-starter-data-redis")

	// JWT (đồng bộ cùng phiên bản 0.12.6)
	implementation("io.jsonwebtoken:jjwt-api:$jjwtVersion")
	runtimeOnly("io.jsonwebtoken:jjwt-impl:$jjwtVersion")
	runtimeOnly("io.jsonwebtoken:jjwt-jackson:$jjwtVersion")

	// Utilities
	implementation("io.github.cdimascio:dotenv-java:3.1.0")
	compileOnly("org.projectlombok:lombok")
	annotationProcessor("org.projectlombok:lombok")

	// Development
	developmentOnly("org.springframework.boot:spring-boot-devtools")
	developmentOnly("org.springframework.boot:spring-boot-docker-compose")

	// Testing
	testImplementation("org.springframework.boot:spring-boot-starter-test")
	testImplementation("org.springframework.security:spring-security-test")
	testCompileOnly("org.projectlombok:lombok")
	testRuntimeOnly("org.junit.platform:junit-platform-launcher")
	testAnnotationProcessor("org.projectlombok:lombok")
}

tasks.withType<Test> {
	useJUnitPlatform()
}
