/* =========================================================
   BITBYBIT — GLOBAL JAVASCRIPT
========================================================= */

document.addEventListener("DOMContentLoaded", () => {

    /* =====================================================
       MOBILE NAVIGATION
    ===================================================== */

    const menuBtn = document.querySelector(".menu-btn");
    const navLinks = document.querySelector(".nav-links");

    if (menuBtn && navLinks) {

        menuBtn.setAttribute("aria-expanded", "false");

        menuBtn.addEventListener("click", () => {

            const open = navLinks.classList.toggle("open");

            menuBtn.setAttribute(
                "aria-expanded",
                String(open)
            );
        });

        navLinks.querySelectorAll("a").forEach(link => {

            link.addEventListener("click", () => {

                navLinks.classList.remove("open");

                menuBtn.setAttribute(
                    "aria-expanded",
                    "false"
                );
            });

        });
    }


    /* =====================================================
       CURSOR GLOW
    ===================================================== */

    const cursor = document.querySelector(".cursor-glow");

    if (cursor) {

        window.addEventListener("pointermove", event => {

            cursor.style.left =
                event.clientX + "px";

            cursor.style.top =
                event.clientY + "px";

        });

    }


    /* =====================================================
       SCROLL REVEAL
    ===================================================== */

    const revealElements =
        document.querySelectorAll(".reveal");

    if ("IntersectionObserver" in window) {

        const revealObserver =
            new IntersectionObserver(
                entries => {

                    entries.forEach(entry => {

                        if (entry.isIntersecting) {

                            entry.target.classList.add(
                                "visible"
                            );

                            revealObserver.unobserve(
                                entry.target
                            );

                        }

                    });

                },
                {
                    threshold: 0.1
                }
            );

        revealElements.forEach(element => {
            revealObserver.observe(element);
        });

    } else {

        revealElements.forEach(element => {
            element.classList.add("visible");
        });

    }


    /* =====================================================
       CURRENT YEAR
    ===================================================== */

    const yearElement =
        document.getElementById("year");

    if (yearElement) {

        yearElement.textContent =
            new Date().getFullYear();

    }


    /* =====================================================
       PROGRAM NAVIGATION
       
       Supports:
       data-program
       data-slug
       .program-link
       .view-program
       .view-program-btn
    ===================================================== */

    document.addEventListener("click", event => {

        const programButton =
            event.target.closest(
                "[data-program], [data-slug], .program-link, .view-program, .view-program-btn"
            );

        if (!programButton) {
            return;
        }

        /*
           If it is already a normal link with a real href,
           allow the browser to handle it.
        */

        const href =
            programButton.getAttribute("href");

        if (
            href &&
            href !== "#" &&
            !href.startsWith("javascript:")
        ) {
            return;
        }

        event.preventDefault();

        const slug =
            programButton.dataset.slug ||
            programButton.getAttribute("data-slug");

        const program =
            programButton.dataset.program ||
            programButton.getAttribute("data-program");

        /*
           If a slug exists, open the program application
           with the slug.
        */

        if (slug) {

            window.location.href =
                "/apply.html?program=" +
                encodeURIComponent(slug);

            return;
        }

        /*
           If only program name exists, send the name.
        */

        if (program) {

            window.location.href =
                "/apply.html?program=" +
                encodeURIComponent(program);

            return;
        }

        /*
           If no data is available, try reading the card.
        */

        const card =
            programButton.closest(
                ".program-card, .program-item, .card"
            );

        if (card) {

            const titleElement =
                card.querySelector(
                    "h2, h3, h4, .program-title"
                );

            if (titleElement) {

                const programName =
                    titleElement.textContent.trim();

                window.location.href =
                    "/apply.html?program=" +
                    encodeURIComponent(programName);

                return;
            }
        }

        console.warn(
            "Program button clicked but no program information was found."
        );

    });


    /* =====================================================
       PROGRAM QUERY PARAMETER
       
       Example:
       /apply.html?program=vlsi-fpga
    ===================================================== */

    const programSelect =
        document.getElementById("program");

    if (programSelect) {

        const params =
            new URLSearchParams(
                window.location.search
            );

        const program =
            params.get("program");

        if (program) {

            const decodedProgram =
                decodeURIComponent(program);

            const options =
                Array.from(
                    programSelect.options
                );

            const matchingOption =
                options.find(option => {

                    return (
                        option.value.toLowerCase() ===
                        decodedProgram.toLowerCase() ||

                        option.text.trim().toLowerCase() ===
                        decodedProgram.trim().toLowerCase()
                    );

                });

            if (matchingOption) {

                programSelect.value =
                    matchingOption.value;

            }

        }

    }


    /* =====================================================
       APPLICATION FORM
       
       Connects to:
       POST /api/applications
    ===================================================== */

    const applicationForm =
        document.getElementById(
            "applicationForm"
        );

    if (applicationForm) {

        applicationForm.addEventListener(
            "submit",
            async event => {

                event.preventDefault();

                const result =
                    document.getElementById(
                        "applicationResult"
                    );

                const programSelect =
                    document.getElementById(
                        "program"
                    );

                const goalInput =
                    document.getElementById(
                        "goal"
                    );

                if (!result) {
                    return;
                }

                const program =
                    programSelect
                        ? programSelect.value.trim()
                        : "";

                const goal =
                    goalInput
                        ? goalInput.value.trim()
                        : "";

                if (!program) {

                    result.textContent =
                        "Please select a program.";

                    result.style.color =
                        "#ff6b6b";

                    return;
                }

                if (!goal) {

                    result.textContent =
                        "Please describe your learning goal.";

                    result.style.color =
                        "#ff6b6b";

                    return;
                }


                result.textContent =
                    "Submitting application...";

                result.style.color =
                    "var(--green)";


                try {

                    /* -----------------------------------------
                       GET CSRF TOKEN
                    ----------------------------------------- */

                    const csrfResponse =
                        await fetch("/api/csrf", {
                            credentials: "same-origin"
                        });

                    if (!csrfResponse.ok) {
                        throw new Error(
                            "Unable to obtain security token."
                        );
                    }

                    const csrfData =
                        await csrfResponse.json();


                    /* -----------------------------------------
                       SUBMIT APPLICATION
                    ----------------------------------------- */

                    const response =
                        await fetch(
                            "/api/applications",
                            {
                                method: "POST",

                                credentials:
                                    "same-origin",

                                headers: {
                                    "Content-Type":
                                        "application/json",

                                    "x-csrf-token":
                                        csrfData.token
                                },

                                body: JSON.stringify({
                                    program: program,
                                    goal: goal
                                })
                            }
                        );


                    const data =
                        await response.json();


                    if (!response.ok) {

                        throw new Error(
                            data.error ||
                            "Application could not be submitted."
                        );

                    }


                    result.textContent =
                        "Application submitted successfully.";

                    result.style.color =
                        "var(--green)";


                    applicationForm.reset();


                    /*
                       Keep selected program if the page
                       was opened from View Program.
                    */

                    if (programSelect) {

                        programSelect.value =
                            program;

                    }

                } catch (error) {

                    console.error(
                        "Application error:",
                        error
                    );

                    result.textContent =
                        error.message ||
                        "Something went wrong while submitting.";

                    result.style.color =
                        "#ff6b6b";

                }

            }
        );

    }


    /* =====================================================
       OLD VERIFY FORM
       
       Supports:
       #verifyForm
       #certId
       #verifyResult
    ===================================================== */

    const verifyForm =
        document.getElementById(
            "verifyForm"
        );

    if (verifyForm) {

        verifyForm.addEventListener(
            "submit",
            async event => {

                event.preventDefault();

                const input =
                    document.getElementById(
                        "certId"
                    );

                const result =
                    document.getElementById(
                        "verifyResult"
                    );

                if (!input || !result) {
                    return;
                }

                const id =
                    input.value.trim();

                if (!id) {

                    result.textContent =
                        "Enter a certificate ID to continue.";

                    result.className =
                        "verify-result";

                    return;
                }

                result.textContent =
                    "Checking certificate...";

                try {

                    const response =
                        await fetch(
                            "/api/certificate/" +
                            encodeURIComponent(id)
                        );

                    const data =
                        await response.json();

                    if (!response.ok) {

                        result.textContent =
                            data.error ||
                            "Certificate not found.";

                        result.className =
                            "verify-result";

                        return;
                    }

                    result.innerHTML =
                        `
                        <strong>
                            Certificate is ${escapeHtml(
                                data.status
                            )}.
                        </strong>
                        <br>
                        Certificate ID:
                        ${escapeHtml(
                            data.certificate_id
                        )}
                        <br>
                        Name:
                        ${escapeHtml(
                            data.name
                        )}
                        <br>
                        Program:
                        ${escapeHtml(
                            data.program_name
                        )}
                        `;

                    result.className =
                        "verify-result";

                } catch (error) {

                    console.error(
                        "Certificate verification error:",
                        error
                    );

                    result.textContent =
                        "Unable to connect to verification server.";

                    result.className =
                        "verify-result";

                }

            }
        );

    }


    /* =====================================================
       NEW VERIFY PAGE
       
       Supports:
       #verifyPageForm
       #certificateId
       #verificationResult
    ===================================================== */

    const verifyPageForm =
        document.getElementById(
            "verifyPageForm"
        );

    if (verifyPageForm) {

        const certificateInput =
            document.getElementById(
                "certificateId"
            );

        const verificationResult =
            document.getElementById(
                "verificationResult"
            );


        /* Allow:
           verify.html?id=BBB-2026-XXXX
        */

        const params =
            new URLSearchParams(
                window.location.search
            );

        const urlId =
            params.get("id");


        if (
            urlId &&
            certificateInput
        ) {

            certificateInput.value =
                urlId;

        }


        verifyPageForm.addEventListener(
            "submit",
            async event => {

                event.preventDefault();

                if (
                    !certificateInput ||
                    !verificationResult
                ) {
                    return;
                }

                const id =
                    certificateInput.value.trim();


                if (!id) {

                    verificationResult.textContent =
                        "Please enter a certificate ID.";

                    verificationResult.className =
                        "verification-result";

                    return;

                }


                verificationResult.textContent =
                    "Checking certificate...";

                verificationResult.className =
                    "verification-result";


                try {

                    /*
                       IMPORTANT:

                       server.js has:
                       GET /api/certificate/:id

                       NOT:
                       /api/certificate/:id/qr
                    */

                    const response =
                        await fetch(
                            "/api/certificate/" +
                            encodeURIComponent(id)
                        );


                    const data =
                        await response.json();


                    if (!response.ok) {

                        verificationResult.textContent =
                            data.error ||
                            "Certificate not found.";

                        verificationResult.className =
                            "verification-result";

                        return;

                    }


                    if (data.valid) {

                        verificationResult.innerHTML =
                            `
                            <strong>
                                Certificate verified.
                            </strong>
                            <br><br>

                            Certificate ID:
                            ${escapeHtml(
                                data.certificate_id
                            )}

                            <br>

                            Name:
                            ${escapeHtml(
                                data.name
                            )}

                            <br>

                            Program:
                            ${escapeHtml(
                                data.program_name
                            )}

                            <br>

                            Status:
                            ${escapeHtml(
                                data.status
                            )}

                            <br>

                            Issued:
                            ${escapeHtml(
                                data.issued_at
                            )}
                            `;

                    } else {

                        verificationResult.textContent =
                            "Certificate is not active.";

                    }


                } catch (error) {

                    console.error(
                        "Verification error:",
                        error
                    );

                    verificationResult.textContent =
                        "Unable to connect to certificate verification server.";

                }

            }
        );

    }


    /* =====================================================
       CONTACT FORM
       
       #contactForm
    ===================================================== */

    const contactForm =
        document.getElementById(
            "contactForm"
        );

    if (contactForm) {

        contactForm.addEventListener(
            "submit",
            event => {

                event.preventDefault();

                const contactResult =
                    document.getElementById(
                        "contactResult"
                    );

                if (contactResult) {

                    contactResult.textContent =
                        "Demo form received. Connect this form to your email/backend before launch.";

                }

                contactForm.reset();

            }
        );

    }


    /* =====================================================
       APPLY NOW BUTTONS
       
       Makes Apply Now go to apply.html
    ===================================================== */

    document.querySelectorAll(
        'a[href="#apply"], .apply-now, .apply-btn'
    ).forEach(button => {

        button.addEventListener(
            "click",
            event => {

                const href =
                    button.getAttribute("href");

                if (
                    href === "#apply" ||
                    href === null
                ) {

                    event.preventDefault();

                    window.location.href =
                        "/apply.html";

                }

            }
        );

    });

});


/* =========================================================
   HTML ESCAPE
========================================================= */

function escapeHtml(value) {

    return String(value)
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#039;");

}