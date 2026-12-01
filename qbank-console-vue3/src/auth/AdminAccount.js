export class AdminAccount {
    /** @type {string} */
    #adminId;

    /** @type {string} */
    #password;

    /**
     * @returns {string}
     */
    getAdminId(){
        return this.#adminId;
    }

    /**
     * @returns {void}
     */
    setAdminId(adminId) {
        this.#adminId = String(adminId);
    }

    /**
     * @returns {string}
     */
    getPassword() {
        return this.#password;
    }

    /**
     * @returns {void}
     */
    setPassword(password) {
        this.#password = String(password);
    }

    /**
     * Khởi tạo đối tượng TokenLogin.
     * @param {string} [adminId] - Mã access token.
     * @param {string} [password] - Mã refresh token.
     */
    constructor(adminId, password) {
        this.setAdminId(adminId);
        this.setPassword(password);
    }

    toString() {
        return "AdminAccount[redacted]";
    }
}