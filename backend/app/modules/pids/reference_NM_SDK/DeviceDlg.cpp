// DeviceDlg.cpp : implementation file
//

#include "stdafx.h"
#include "TestTcpIp.h"
#include "DeviceDlg.h"
#include ".\devicedlg.h"


// CDeviceDlg dialog

IMPLEMENT_DYNAMIC(CDeviceDlg, CDialog)
CDeviceDlg::CDeviceDlg(TCHAR* pTitle, int nDevice, int nMin, int nMax, CWnd* pParent /*=NULL*/)
	: CDialog(CDeviceDlg::IDD, pParent)
	, m_szTitle( pTitle )
	, m_nDevice(nDevice)
	, m_nMin(nMin)
	, m_nMax(nMax)
{
	if ( m_nDevice < m_nMin )
		m_nDevice = m_nMin;
	if ( m_nDevice > m_nMax )
		m_nDevice = m_nMax;
}

CDeviceDlg::~CDeviceDlg()
{
}

void CDeviceDlg::DoDataExchange(CDataExchange* pDX)
{
	CDialog::DoDataExchange(pDX);
	DDX_Text(pDX, IDC_DEVICE, m_nDevice);
	DDV_MinMaxInt(pDX, m_nDevice, m_nMin, m_nMax);
	DDX_Control(pDX, IDC_DEVICE_SPN, m_spnDevice);
}


BEGIN_MESSAGE_MAP(CDeviceDlg, CDialog)
END_MESSAGE_MAP()


// CDeviceDlg message handlers

BOOL CDeviceDlg::OnInitDialog()
{
	CDialog::OnInitDialog();

	SetWindowText( m_szTitle );
	m_spnDevice.SetRange( m_nMin, m_nMax );

	return TRUE;  // return TRUE unless you set the focus to a control
	// EXCEPTION: OCX Property Pages should return FALSE
}
