import express from 'express';

const app = express();
const PORT = process.env.MOCK_SERVER_PORT || 3000;

app.use(express.json());

const sampleLeverPostings = [
  {
    id: 'cloudflare-sde-intern-2028-001',
    text: 'Software Engineer Intern - Summer 2025',
    createdAt: 1716000000000,
    hostedUrl: 'https://jobs.lever.co/cloudflare/cloudflare-sde-intern-2028-001',
    applyUrl: 'https://jobs.lever.co/cloudflare/cloudflare-sde-intern-2028-001/apply',
    categories: {
      commitment: 'Internship',
      location: 'Bengaluru, India',
      team: 'Engineering'
    },
    workplaceType: 'hybrid',
    descriptionPlain: 'We are looking for Software Engineer Interns from batch of 2028 or 2027. Paid internship with stipend.',
    salaryRange: {
      min: 50000,
      max: 80000,
      currency: 'INR',
      interval: 'per month'
    }
  },
  {
    id: 'cloudflare-fullstack-intern-002',
    text: 'Full-Stack Developer Intern',
    createdAt: 1716100000000,
    hostedUrl: 'https://jobs.lever.co/cloudflare/cloudflare-fullstack-intern-002',
    applyUrl: 'https://jobs.lever.co/cloudflare/cloudflare-fullstack-intern-002/apply',
    categories: {
      commitment: 'Internship',
      location: 'Remote, India',
      team: 'Frontend'
    },
    workplaceType: 'remote',
    descriptionPlain: 'Full-Stack Internship opportunity for students graduating in 2028.',
    salaryRange: null
  },
  {
    id: 'cloudflare-senior-backend-003',
    text: 'Senior Backend Engineer',
    createdAt: 1716200000000,
    hostedUrl: 'https://jobs.lever.co/cloudflare/cloudflare-senior-backend-003',
    applyUrl: 'https://jobs.lever.co/cloudflare/cloudflare-senior-backend-003/apply',
    categories: {
      commitment: 'Full-time',
      location: 'Bengaluru, India',
      team: 'Engineering'
    },
    workplaceType: 'onsite',
    descriptionPlain: '5+ years experience required for Senior Backend Engineer.'
  }
];

app.get('/v0/postings/:company', (req, res) => {
  const company = req.params.company;
  if (company === 'cloudflare' || company === 'mockcompany') {
    return res.json(sampleLeverPostings);
  }
  return res.json([]);
});

if (require.main === module) {
  app.listen(PORT, () => {
    console.log(`Mock Lever API Server running on http://localhost:${PORT}`);
  });
}

export { app };
