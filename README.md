<a href="https://raulaltamirano.github.io/RaulAltamirano/">
  <picture>
    <source media="(prefers-reduced-motion: reduce)" srcset="assets/hero-static.svg">
    <img src="assets/hero.svg" width="100%" alt="Raúl Altamirano, full-stack developer. A 3D stack of four layers: interface, API, data and infrastructure.">
  </picture>
</a>

I'm a full-stack developer who ships complete web products, from the interface people touch to the infrastructure that keeps it running. I care about clean architecture, maintainable code and straightforward collaboration.

**[Open the interactive 3D version →](https://raulaltamirano.github.io/RaulAltamirano/)**

## Stack

| Layer | Tools |
| --- | --- |
| **Interface** | React · Next.js · Vue · Nuxt · TypeScript · Tailwind CSS |
| **API** | Node.js · Python · Go · REST · GraphQL |
| **Data** | PostgreSQL · MongoDB · Redis |
| **Infrastructure** | AWS · Docker · Kubernetes · GitHub Actions · Linux |

Currently exploring distributed systems and AI-powered tooling. Problem solving on [LeetCode](https://leetcode.com/RaulAltamirano) and [Codewars](https://www.codewars.com/users/lPacman).

## Contact

Open to freelance projects, full-time roles and technical collaborations, in English or Spanish. I usually reply within a few days.

[Email](mailto:altamirano.developer@gmail.com) · [LinkedIn](https://www.linkedin.com/in/ra%C3%BAl-altamirano-lozano-954281247/) · [Portfolio](https://raulaltamirano.github.io/RaulAltamirano/)

<details>
<summary>How this profile is built</summary>

<br>

GitHub strips JavaScript from READMEs, so the image above is an SVG whose 3D is solved ahead of time by [`tools/build_hero.py`](tools/build_hero.py). The [site](site) draws the same stack live with Three.js and no build step:

| File | Responsibility |
| --- | --- |
| [`site/js/motion.js`](site/js/motion.js) | Easing and a frame-rate independent spring |
| [`site/js/timeline.js`](site/js/timeline.js) | The scroll story as data: scroll position in, pose out |
| [`site/js/scene/`](site/js/scene) | Models, lights, camera and the frame loop |
| [`site/js/main.js`](site/js/main.js) | Connects the scene to the page |

```bash
node --test "tests/*.test.mjs"
python3 -m http.server --directory site
```

</details>
